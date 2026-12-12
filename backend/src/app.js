const express = require("express");
const cors = require("cors");
const errorHandler = require("./middlewares/errorHandler.js");
const securityHeaders = require("./middlewares/securityHeaders.js");

const authRoutes = require("./routes/auth.routes.js");
const memberRoutes = require("./routes/member.routes.js");
const facilityRoutes = require("./routes/facility.routes.js");
const reservationRoutes = require("./routes/reservation.routes.js");
const campRegistrationRoutes = require("./routes/campRegistration.routes.js");
const productRoutes = require("./routes/product.routes.js");
const youthRoutes = require("./routes/youth.routes.js");
const canteenRoutes = require("./routes/canteen.routes.js");
const footballRoutes = require("./routes/football.routes.js");
const tennisRoutes = require("./routes/tennis.routes.js");
const padelRoutes = require("./routes/padel.routes.js");
const pelotaPaletaRoutes = require("./routes/pelotaPaleta.routes.js");
const salonRoutes = require("./routes/salon.routes.js");
const dashboardRoutes = require("./routes/dashboard.routes.js");
const paymentRoutes = require("./routes/payment.routes.js");
const uploadRoutes = require("./routes/upload.routes.js");
const communicationRoutes = require("./routes/communication.routes.js");

const app = express();

app.disable("x-powered-by");
// Render (y la mayoría de los PaaS) ponen un proxy delante: sin esto req.ip
// sería siempre la IP del proxy y el límite de intentos no funcionaría.
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));
app.use(securityHeaders);

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  ...(process.env.FRONTEND_URL || "").split(","),
]
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);

// Vistas previas de Vercel: por defecto se aceptan todas (comportamiento
// anterior). Definí ALLOWED_ORIGIN_REGEX, por ejemplo
// ^https://depor-[a-z0-9-]+\.vercel\.app$ , para aceptar solo las del proyecto.
const previewOriginRegex = process.env.ALLOWED_ORIGIN_REGEX
  ? new RegExp(process.env.ALLOWED_ORIGIN_REGEX)
  : null;

function isAllowedOrigin(origin) {
  if (allowedOrigins.includes(origin)) return true;
  if (previewOriginRegex) return previewOriginRegex.test(origin);
  try {
    return /\.vercel\.app$/.test(new URL(origin).hostname);
  } catch {
    return false;
  }
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      return callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }),
);
app.use(express.json({ limit: "200kb" }));
app.use(express.urlencoded({ extended: true, limit: "200kb" }));

app.get("/api/health", (req, res) => {
  res.status(200).json({ message: "Server is running" });
});

app.use("/api/auth", authRoutes);
app.use("/api/members", memberRoutes);
app.use("/api/facilities", facilityRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/camp-registrations", campRegistrationRoutes);
app.use("/api/products", productRoutes);
app.use("/api/youth", youthRoutes);
app.use("/api/canteen", canteenRoutes);
app.use("/api/football", footballRoutes);
app.use("/api/tennis", tennisRoutes);
app.use("/api/padel", padelRoutes);
app.use("/api/pelota-paleta", pelotaPaletaRoutes);
app.use("/api/salon", salonRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/communication", communicationRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/pool", require("./routes/pool.routes.js"));
app.use("/api/settings", require("./routes/settings.routes.js"));
app.use("/api/bookings", require("./routes/courtBooking.routes.js"));
app.use("/api/courses", require("./routes/course.routes.js"));
app.use("/api/card", require("./routes/card.routes.js"));

app.use("/api", (req, res) => {
  res.status(404).json({ status: "error", message: "Ruta no encontrada" });
});

app.use(errorHandler);

module.exports = app;
