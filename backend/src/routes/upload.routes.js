const express = require("express");
const router = express.Router();
const multer = require("multer");
const cloudinary = require("../config/cloudinary.js");
const { rateLimit } = require("../middlewares/rateLimit.js");

// La foto del carnet se sube desde el formulario público de asociación (antes
// de que exista el socio), por eso el endpoint no exige login. Para que no
// pueda usarse como almacenamiento gratuito: solo imágenes JPG/PNG/WEBP de
// hasta 5 MB, se recortan a 500x500 y hay un límite de subidas por IP.
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME.includes(file.mimetype)) return cb(null, true);
    const error = new Error("Solo se permiten imágenes JPG, PNG o WEBP");
    error.statusCode = 400;
    cb(error, false);
  },
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyPrefix: "upload",
  message: "Se alcanzó el límite de subidas de fotos. Probá más tarde.",
});

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "depor_socios",
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
        transformation: [{ width: 500, height: 500, crop: "limit" }],
      },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
    stream.end(buffer);
  });
}

router.post(
  "/photo",
  uploadLimiter,
  upload.single("photo"),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ message: "No se subió ningún archivo de imagen." });
      }
      const result = await uploadToCloudinary(req.file.buffer);
      return res.status(200).json({ url: result.secure_url });
    } catch (error) {
      console.error("Error al subir a Cloudinary:", error);
      const err = new Error(
        "No se pudo procesar la imagen. Probá con otra foto.",
      );
      err.statusCode = error.statusCode || 502;
      next(err);
    }
  },
);

module.exports = router;
