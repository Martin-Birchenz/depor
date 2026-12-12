const facilityService = require("../services/facility.service.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");

class FacilityController {
  async getAll(req, res, next) {
    try {
      // Acepta ?sportType= (y ?SportType= por compatibilidad). Antes el
      // filtro no se aplicaba por una diferencia de mayúsculas.
      const sportType = req.query.sportType || req.query.SportType;
      const { all } = req.query;
      const onlyActive = all !== "true";
      const facilities = await facilityService.getAllFacilities({
        sportType,
        onlyActive,
      });
      return sendSuccess(res, facilities, "Facilities found successfully", 200);
    } catch (error) {
      next(error);
    }
  }
  async getById(req, res, next) {
    try {
      const { id } = req.params;
      const facility = await facilityService.getFacilityById(id);
      return sendSuccess(res, facility, "Facility found successfully", 200);
    } catch (error) {
      next(error);
    }
  }
  async create(req, res, next) {
    try {
      const facility = await facilityService.createFacility(req.body);
      return sendSuccess(res, facility, "Facility created successfully", 201);
    } catch (error) {
      next(error);
    }
  }
  async update(req, res, next) {
    try {
      const { id } = req.params;
      const updated = await facilityService.updateFacility(id, req.body);
      return sendSuccess(res, updated, "Facility updated successfully", 200);
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new FacilityController();
