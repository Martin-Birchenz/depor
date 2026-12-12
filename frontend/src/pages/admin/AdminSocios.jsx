import React, { useEffect, useState, useCallback } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  getMembers,
  registerMember,
  updateMember,
  updateMemberStatus,
  deleteMember,
  uploadMemberPhoto,
  applyPrepaidPlan,
  sendDebtorReminders,
  broadcastCampaign,
} from "../../service/member.service";
import { useToast } from "../../hooks/useToast";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import MemberPaymentsModal from "../../components/admin/MemberPaymentsModal";
import MemberCardModal from "../../components/admin/MemberCardModal";

export default function AdminSocios() {
  const { addToast } = useToast();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [categoryFilter, setCategoryFilter] = useState("todas");

  // Fila expandida para ver familiares / tutor
  const [expandedMemberId, setExpandedMemberId] = useState(null);

  // Modal Alta / Edición
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  // Modal de cobro de cuota / historial de pagos
  const [paymentsMember, setPaymentsMember] = useState(null);
  const [cardMember, setCardMember] = useState(null);

  // Modal Plan Adelantado
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [planForm, setPlanForm] = useState({
    months: 12,
    planName: "Iluminación Cancha 3 Tenis",
    amountPaid: "",
    isSpecialException: false,
    exceptionReason: "",
  });
  const [savingPlan, setSavingPlan] = useState(false);

  // Modal Eliminación con Precaución
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const defaultMemberState = {
    firstName: "",
    lastName: "",
    dni: "",
    cuit: "",
    birthDate: "",
    email: "",
    phone: "",
    address: "",
    category: "general",
    memberNumber: "",
    photoUrl: "",
    createdAt: new Date().toISOString().split("T")[0],
    tutorInfo: {
      fullName: "",
      dni: "",
      phone: "",
      relationship: "Padre/Madre",
    },
    familyMembers: [],
  };

  const [newMember, setNewMember] = useState(defaultMemberState);

  const categoryLabels = {
    general: "Socio General",
    cadete: "Cadete / Juvenil",
    familiar: "Grupo Familiar",
    vitalicio: "Vitalicio",
    honorario: "Socio Honorario",
  };

  const [sendingReminders, setSendingReminders] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [campaignData, setCampaignData] = useState({
    title: "",
    message: "",
    projectGoal: "",
    linkAction: "",
  });

  const fetchSocios = useCallback(async () => {
    try {
      const data = await getMembers();
      setMembers(data || []);
    } catch (error) {
      console.error("Error al cargar socios:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSocios();
  }, [fetchSocios]);

  const parseFamilyList = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const addFamilyMember = () => {
    setNewMember((prev) => ({
      ...prev,
      familyMembers: [
        ...prev.familyMembers,
        { fullName: "", dni: "", relationship: "Hijo/a", birthDate: "" },
      ],
    }));
  };

  const removeFamilyMember = (index) => {
    setNewMember((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.filter((_, i) => i !== index),
    }));
  };

  const updateFamilyMember = (index, field, value) => {
    setNewMember((prev) => {
      const updated = [...prev.familyMembers];
      updated[index][field] = value;
      return { ...prev, familyMembers: updated };
    });
  };

  const toggleExpand = (id) => {
    setExpandedMemberId((prev) => (prev === id ? null : id));
  };

  const filteredMembers = members.filter((m) => {
    const fullName =
      `${m.first_name || m.firstName || ""} ${m.last_name || m.lastName || ""}`.toLowerCase();
    const dni = String(m.dni || "");
    const cuit = String(m.cuit || "");
    const address = String(m.address || "").toLowerCase();
    const matchesSearch =
      fullName.includes(search.toLowerCase()) ||
      dni.includes(search) ||
      cuit.includes(search) ||
      address.includes(search.toLowerCase());
    const memberStatus = m.status || "active";
    const matchesStatus =
      statusFilter === "todos" || memberStatus === statusFilter;
    const matchesCategory =
      categoryFilter === "todas" || m.category === categoryFilter;

    return matchesSearch && matchesStatus && matchesCategory;
  });

  const totalPeopleCount = filteredMembers.reduce((acc, m) => {
    const fam =
      m.category === "familiar" ? parseFamilyList(m.family_members) : [];
    return acc + 1 + fam.length;
  }, 0);

  const handleStatusChange = async (id, newStatus) => {
    try {
      await updateMemberStatus(id, newStatus);
      setMembers((prev) =>
        prev.map((m) =>
          m.idmembers === id || m.id === id ? { ...m, status: newStatus } : m,
        ),
      );
      addToast("Estado actualizado con éxito", "success");
    } catch (error) {
      addToast("Error al actualizar el estado del socio.", "error");
    }
  };

  const handleDownloadPDF = () => {
    if (filteredMembers.length === 0) {
      addToast("No hay socios en la lista para exportar.", "error");
      return;
    }

    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    const todayStr = new Date().toLocaleDateString("es-AR");

    doc.setFontSize(15);
    doc.setFont("helvetica", "bold");
    doc.text("CLUB DEPORTIVO NOGOYÁ - PADRÓN DE SOCIOS", 14, 15);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Fecha de emisión: ${todayStr} | Titulares: ${filteredMembers.length} | Total personas (con grupo familiar): ${totalPeopleCount}`,
      14,
      21,
    );

    const sorted = [...filteredMembers].sort((a, b) =>
      (a.last_name || "").localeCompare(b.last_name || "", "es"),
    );

    const statusMap = {
      active: "Al Día",
      debtor: "Deudor",
      inactive: "Inactivo",
    };

    const rows = sorted.map((m) => {
      const famList =
        m.category === "familiar" ? parseFamilyList(m.family_members) : [];
      const famText =
        famList.length > 0
          ? famList
              .map((f) => `${f.fullName} (${f.relationship || "Fam."})`)
              .join(", ")
          : "-";

      return [
        `#${String(m.member_number || m.idmembers).padStart(4, "0")}`,
        `${m.last_name || ""}, ${m.first_name || ""}`,
        m.dni || "-",
        categoryLabels[m.category] || m.category || "General",
        m.phone || "-",
        m.address || "-",
        famText,
        m.paid_until ? formatDate(m.paid_until) : "Sin reg.",
        statusMap[m.status || "active"] || "Al Día",
      ];
    });

    autoTable(doc, {
      startY: 25,
      head: [
        [
          "N°",
          "Apellido y Nombre",
          "DNI",
          "Categoría",
          "Teléfono",
          "Domicilio",
          "Grupo Familiar",
          "Paga Hasta",
          "Estado",
        ],
      ],
      body: rows,
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: {
        fillColor: [20, 20, 20],
        textColor: 255,
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [246, 246, 246] },
      columnStyles: {
        0: { cellWidth: 14 },
        1: { cellWidth: 42 },
        2: { cellWidth: 22 },
        3: { cellWidth: 26 },
        4: { cellWidth: 26 },
        5: { cellWidth: 38 },
        6: { cellWidth: 55 },
        7: { cellWidth: 22 },
        8: { cellWidth: 18 },
      },
    });

    doc.save(`Padron_Socios_ElDepor_${todayStr.replace(/\//g, "-")}.pdf`);
    addToast("PDF del padrón descargado correctamente", "success");
  };

  const openDeleteModal = (member) => {
    setMemberToDelete(member);
    setDeleteConfirmText("");
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async (e) => {
    e.preventDefault();
    if (!memberToDelete) return;
    if (deleteConfirmText.trim().toUpperCase() !== "ELIMINAR") return;

    setDeleting(true);
    try {
      const id = memberToDelete.idmembers || memberToDelete.id;
      await deleteMember(id);
      setMembers((prev) => prev.filter((m) => (m.idmembers || m.id) !== id));
      addToast("Socio eliminado definitivamente del padrón", "success");
      setShowDeleteModal(false);
      setMemberToDelete(null);
      setDeleteConfirmText("");
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo eliminar el socio",
        "error",
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleSendDebtorReminders = async () => {
    const confirmed = window.confirm(
      "¿Confirmas el envío de correos electrónicos con botón de pago a todos los socios deudores?",
    );
    if (!confirmed) return;

    setSendingReminders(true);
    try {
      const res = await sendDebtorReminders();
      addToast(res.message || "Recordatorios enviados exitosamente", "success");
    } catch (err) {
      addToast(
        err.response?.data?.message ||
          err.message ||
          "Error al enviar recordatorios",
        "error",
      );
    } finally {
      setSendingReminders(false);
    }
  };

  const handleBroadcastSubmit = async (e) => {
    e.preventDefault();
    setSendingBroadcast(true);
    try {
      const res = await broadcastCampaign(campaignData);
      addToast(res.message || "Campaña difundida a los socios", "success");
      setShowCampaignModal(false);
      setCampaignData({
        title: "",
        message: "",
        projectGoal: "",
        linkAction: "",
      });
    } catch (err) {
      addToast(
        err.response?.data?.message || err.message || "Error al difundir",
        "error",
      );
    } finally {
      setSendingBroadcast(false);
    }
  };

  const CUOTA_VALOR_ADMIN = 5000;

  const openPlanModal = (member) => {
    setSelectedMember(member);
    const initialMonths = 12;
    setPlanForm({
      months: initialMonths,
      planName: "Iluminación Cancha 3 Tenis",
      amountPaid: initialMonths * CUOTA_VALOR_ADMIN,
      isSpecialException: false,
      exceptionReason: "",
    });
    setShowPlanModal(true);
  };

  const handleMonthsChange = (newMonths) => {
    const m = Number(newMonths);
    setPlanForm((prev) => ({
      ...prev,
      months: m,
      amountPaid: prev.isSpecialException
        ? prev.amountPaid
        : m * CUOTA_VALOR_ADMIN,
    }));
  };

  const handlePlanSubmit = async (e) => {
    e.preventDefault();
    if (!selectedMember) return;
    setSavingPlan(true);

    try {
      const id = selectedMember.idmembers || selectedMember.id;
      const res = await applyPrepaidPlan(id, planForm);
      addToast(res.message, "success");
      setShowPlanModal(false);
      fetchSocios();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSavingPlan(false);
    }
  };

  const resetForm = () => {
    setNewMember(defaultMemberState);
    setPhotoFile(null);
    setPhotoPreview(null);
    setIsEditing(false);
    setEditingId(null);
  };

  const openEditModal = (member) => {
    setIsEditing(true);
    setEditingId(member.idmembers || member.id);

    let parsedTutor = {
      fullName: "",
      dni: "",
      phone: "",
      relationship: "Padre/Madre",
    };
    if (member.tutor_info) {
      try {
        parsedTutor =
          typeof member.tutor_info === "string"
            ? JSON.parse(member.tutor_info)
            : member.tutor_info;
      } catch {
        parsedTutor = {
          fullName: "",
          dni: "",
          phone: "",
          relationship: "Padre/Madre",
        };
      }
    }

    const parsedFamily = parseFamilyList(member.family_members);

    const regDate = member.created_at
      ? member.created_at.split("T")[0]
      : new Date().toISOString().split("T")[0];
    const bDate = member.birth_date ? member.birth_date.split("T")[0] : "";

    setNewMember({
      firstName: member.first_name || member.firstName || "",
      lastName: member.last_name || member.lastName || "",
      dni: member.dni || "",
      cuit: member.cuit || "",
      birthDate: bDate,
      email: member.email || "",
      phone: member.phone || "",
      address: member.address || "",
      category: member.category || "general",
      memberNumber: member.member_number || "",
      photoUrl: member.photo_url || member.photoUrl || "",
      createdAt: regDate,
      tutorInfo: parsedTutor,
      familyMembers: parsedFamily,
    });

    setPhotoPreview(member.photo_url || member.photoUrl || null);
    setShowModal(true);
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      let uploadedUrl = newMember.photoUrl;
      if (photoFile) {
        uploadedUrl = await uploadMemberPhoto(photoFile);
      }

      const payload = {
        ...newMember,
        photoUrl: uploadedUrl,
        memberNumber: newMember.memberNumber
          ? Number(newMember.memberNumber)
          : null,
      };

      if (isEditing && editingId) {
        await updateMember(editingId, payload);
        addToast("Datos del socio actualizados con éxito", "success");
      } else {
        await registerMember(payload);
        addToast("Socio registrado con éxito", "success");
      }

      setShowModal(false);
      resetForm();
      fetchSocios();
    } catch (error) {
      addToast(
        error.response?.data?.message || "Error al procesar el socio.",
        "error",
      );
      console.error(error);
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    const parts = String(dateStr).split("T")[0].split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return dateStr;
  };

  return (
    <div>
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
        <div>
          <h2 className="fw-bold mb-1">Padrón de Socios</h2>
          <small className="text-muted">
            Titulares: <strong>{filteredMembers.length}</strong> | Total
            personas (con familiares): <strong>{totalPeopleCount}</strong>
          </small>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline-success btn-sm fw-bold px-3 py-2"
            onClick={handleDownloadPDF}
          >
            Descargar PDF
          </button>

          <button
            type="button"
            className="btn btn-outline-danger btn-sm fw-bold px-3 py-2"
            onClick={handleSendDebtorReminders}
            disabled={sendingReminders || sendingBroadcast}
          >
            {sendingReminders
              ? "Enviando recordatorios..."
              : "Notificar Deudores"}
          </button>

          <button
            type="button"
            className="btn btn-outline-dark btn-sm fw-bold px-3 py-2"
            onClick={() => setShowCampaignModal(true)}
            disabled={sendingReminders || sendingBroadcast}
          >
            Difundir Proyecto / Obra
          </button>

          <button
            type="button"
            className="btn btn-dark btn-sm fw-bold px-3 py-2"
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
          >
            + Nuevo Socio
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="card border-0 shadow-sm p-3 mb-4 bg-white">
        <div className="row g-3 align-items-center">
          <div className="col-12 col-md-5">
            <input
              type="text"
              className="form-control"
              placeholder="Buscar por nombre, DNI, CUIT o domicilio..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="col-12 col-md-3">
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="todos">Todos los estados</option>
              <option value="active">Al Día / Activos</option>
              <option value="debtor">Deudores</option>
              <option value="inactive">Inactivos</option>
            </select>
          </div>
          <div className="col-12 col-md-3">
            <select
              className="form-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="todas">Todas las categorías</option>
              <option value="general">Socio General</option>
              <option value="cadete">Cadete / Juvenil</option>
              <option value="familiar">Grupo Familiar</option>
              <option value="vitalicio">Vitalicio</option>
              <option value="honorario">Socio Honorario</option>
            </select>
          </div>
          <div className="col-12 col-md-1 text-md-end text-muted small">
            <strong>{filteredMembers.length}</strong>
          </div>
        </div>
      </div>

      {/* Tabla de Socios */}
      <div className="card border-0 shadow-sm overflow-hidden bg-white">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-light small text-uppercase">
              <tr>
                <th className="ps-3">N° Socio</th>
                <th>Foto</th>
                <th>Nombre y apellido</th>
                <th>DNI / CUIT / F. Nac</th>
                <th>Contacto / Domicilio</th>
                <th>Categoría</th>
                <th>Cuota paga hasta</th>
                <th>Estado</th>
                <th className="text-end pe-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingSpinner message="Cargando socios..." />
              ) : filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan="9" className="text-center py-5 text-muted">
                    No se encontraron socios con ese criterio de búsqueda.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member) => {
                  const id = member.idmembers || member.id;
                  const name = `${member.first_name || member.firstName} ${member.last_name || member.lastName}`;
                  const currentStatus = member.status || "active";
                  const photo = member.photo_url || member.photoUrl;

                  let planInfo = null;
                  if (member.prepaid_plan) {
                    try {
                      planInfo =
                        typeof member.prepaid_plan === "string"
                          ? JSON.parse(member.prepaid_plan)
                          : member.prepaid_plan;
                    } catch {
                      planInfo = null;
                    }
                  }

                  const familyList = parseFamilyList(member.family_members);

                  let tutorData = null;
                  if (member.tutor_info) {
                    try {
                      tutorData =
                        typeof member.tutor_info === "string"
                          ? JSON.parse(member.tutor_info)
                          : member.tutor_info;
                    } catch {
                      tutorData = null;
                    }
                  }

                  const isExpanded = expandedMemberId === id;

                  return (
                    <React.Fragment key={id}>
                      <tr>
                        <td className="ps-3 fw-bold text-muted">
                          #{String(member.member_number || id).padStart(4, "0")}
                        </td>
                        <td>
                          {photo ? (
                            <img
                              src={photo}
                              alt={name}
                              className="rounded-circle object-fit-cover"
                              style={{ width: "36px", height: "36px" }}
                            />
                          ) : (
                            <div
                              className="rounded-circle bg-secondary bg-opacity-25 d-flex align-items-center justify-content-center text-muted fw-bold"
                              style={{
                                width: "36px",
                                height: "36px",
                                fontSize: "13px",
                              }}
                            >
                              {name.charAt(0)}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="fw-bold text-dark">{name}</div>
                          <small className="text-muted">
                            Ingreso: {formatDate(member.created_at)}
                          </small>
                        </td>
                        <td className="small">
                          <div>DNI: {member.dni}</div>
                          {member.cuit && (
                            <div className="text-muted">
                              CUIT: {member.cuit}
                            </div>
                          )}
                          {member.birth_date && (
                            <div
                              className="text-primary"
                              style={{ fontSize: "11px" }}
                            >
                              Nac: {formatDate(member.birth_date)}
                            </div>
                          )}
                        </td>
                        <td className="small">
                          <div>Tel: {member.phone}</div>
                          {member.address ? (
                            <div className="text-muted fst-italic">
                              Dom: {member.address}
                            </div>
                          ) : (
                            <div
                              className="text-muted"
                              style={{ fontSize: "11px" }}
                            >
                              Sin domicilio
                            </div>
                          )}
                        </td>
                        <td>
                          <div>
                            <span className="badge bg-light text-dark border">
                              {categoryLabels[member.category] ||
                                member.category ||
                                "General"}
                            </span>
                          </div>

                          {member.category === "familiar" && (
                            <button
                              type="button"
                              className="btn btn-sm btn-link p-0 text-decoration-none small text-primary"
                              onClick={() => toggleExpand(id)}
                            >
                              {isExpanded
                                ? "▲ Ocultar grupo"
                                : `▼ Ver grupo (${familyList.length})`}
                            </button>
                          )}

                          {member.category === "cadete" && tutorData && (
                            <button
                              type="button"
                              className="btn btn-sm btn-link p-0 text-decoration-none small text-info"
                              onClick={() => toggleExpand(id)}
                            >
                              {isExpanded ? "▲ Ocultar tutor" : "▼ Ver tutor"}
                            </button>
                          )}
                        </td>
                        <td className="small">
                          {member.category === "honorario" ? (
                            <span className="text-muted fst-italic">
                              Exento
                            </span>
                          ) : member.paid_until ? (
                            <div>
                              <strong>{formatDate(member.paid_until)}</strong>
                              {planInfo && (
                                <div>
                                  <span
                                    className="badge bg-info text-dark"
                                    style={{ fontSize: "10px" }}
                                  >
                                    {planInfo.planName || "Plan Obra"} (
                                    {planInfo.monthsPrepaid}m)
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted">Sin registro</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              currentStatus === "active"
                                ? "bg-success"
                                : currentStatus === "debtor"
                                  ? "bg-danger"
                                  : "bg-secondary"
                            }`}
                          >
                            {currentStatus === "active"
                              ? "Al Día"
                              : currentStatus === "debtor"
                                ? "Deudor"
                                : "Inactivo"}
                          </span>
                        </td>
                        <td className="text-end pe-3">
                          <div className="d-flex align-items-center justify-content-end gap-2">
                            <button
                              type="button"
                              className="btn btn-outline-secondary btn-sm py-0 px-2"
                              title="Editar información del socio"
                              onClick={() => openEditModal(member)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-success btn-sm py-0 px-2"
                              title="Cobrar cuota y ver historial de pagos"
                              onClick={() => setPaymentsMember(member)}
                              disabled={member.category === "honorario"}
                            >
                              $ Pagos
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-dark btn-sm py-0 px-2"
                              title="Carnet digital del socio"
                              onClick={() => setCardMember(member)}
                            >
                              Carnet
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-primary btn-sm py-0 px-2"
                              title="Cargar pago voluntario anticipado / aporte de obras"
                              onClick={() => openPlanModal(member)}
                              disabled={member.category === "honorario"}
                            >
                              + Plan Obra
                            </button>
                            <select
                              className="form-select form-select-sm d-inline-block w-auto py-0"
                              value={currentStatus}
                              onChange={(e) =>
                                handleStatusChange(id, e.target.value)
                              }
                            >
                              <option value="active">Al Día</option>
                              <option value="debtor">Deudor</option>
                              <option value="inactive">Inactivo</option>
                            </select>
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm py-0 px-2"
                              title="Eliminar socio con confirmación"
                              onClick={() => openDeleteModal(member)}
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Fila desplegable con detalle del Grupo Familiar o Tutor */}
                      {isExpanded && (
                        <tr className="bg-light">
                          <td colSpan="9" className="p-3">
                            {member.category === "familiar" && (
                              <div className="p-3 bg-white rounded border">
                                <h6 className="fw-bold mb-2 text-dark">
                                  Integrantes adheridos al Grupo Familiar de{" "}
                                  {name}
                                </h6>
                                {familyList.length === 0 ? (
                                  <p className="text-muted small mb-0">
                                    No se registraron integrantes adicionales
                                    para este titular.
                                  </p>
                                ) : (
                                  <div className="table-responsive">
                                    <table className="table table-sm table-bordered mb-0 small">
                                      <thead className="table-light">
                                        <tr>
                                          <th>Nombre completo</th>
                                          <th>DNI</th>
                                          <th>Vínculo</th>
                                          <th>Fecha de Nacimiento</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {familyList.map((fam, idx) => (
                                          <tr key={idx}>
                                            <td className="fw-semibold">
                                              {fam.fullName}
                                            </td>
                                            <td>{fam.dni}</td>
                                            <td>
                                              {fam.relationship || "Familiar"}
                                            </td>
                                            <td>{formatDate(fam.birthDate)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )}

                            {member.category === "cadete" && tutorData && (
                              <div className="p-3 bg-white rounded border">
                                <h6 className="fw-bold mb-2 text-dark">
                                  Tutor / Responsable Legal de {name}
                                </h6>
                                <div className="row g-2 small">
                                  <div className="col-md-3">
                                    <strong>Nombre:</strong>{" "}
                                    {tutorData.fullName || "-"}
                                  </div>
                                  <div className="col-md-3">
                                    <strong>DNI:</strong> {tutorData.dni || "-"}
                                  </div>
                                  <div className="col-md-3">
                                    <strong>Teléfono:</strong>{" "}
                                    {tutorData.phone || "-"}
                                  </div>
                                  <div className="col-md-3">
                                    <strong>Vínculo:</strong>{" "}
                                    {tutorData.relationship || "Padre/Madre"}
                                  </div>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Eliminar Socio con Precaución */}
      {showDeleteModal && memberToDelete && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.75)", zIndex: 1070 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-danger border-2 shadow">
              <div className="modal-header bg-danger text-white">
                <h5 className="modal-title fw-bold">
                  Eliminar Socio Definitivamente
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowDeleteModal(false)}
                ></button>
              </div>
              <form onSubmit={handleConfirmDelete}>
                <div className="modal-body p-4">
                  <div className="alert alert-warning small">
                    <strong>Atención:</strong> Esta acción borrará de forma
                    permanente el registro del socio y su grupo familiar
                    asociado. Si solo querés darlo de baja temporalmente sin
                    perder sus datos, cambiale el estado a{" "}
                    <strong>Inactivo</strong>.
                  </div>

                  <div className="bg-light p-3 rounded border mb-3 small">
                    <div>
                      <strong>Socio:</strong> {memberToDelete.first_name}{" "}
                      {memberToDelete.last_name}
                    </div>
                    <div>
                      <strong>N° Socio:</strong> #
                      {String(
                        memberToDelete.member_number ||
                          memberToDelete.idmembers,
                      ).padStart(4, "0")}
                    </div>
                    <div>
                      <strong>DNI:</strong> {memberToDelete.dni}
                    </div>
                  </div>

                  <label className="form-label small fw-bold">
                    Para confirmar, escribí la palabra{" "}
                    <span className="text-danger">ELIMINAR</span>:
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="ELIMINAR"
                    className="form-control form-control-sm"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                  />
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowDeleteModal(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={
                      deleting ||
                      deleteConfirmText.trim().toUpperCase() !== "ELIMINAR"
                    }
                    className="btn btn-sm btn-danger fw-bold px-3"
                  >
                    {deleting ? "Eliminando..." : "Confirmar Eliminación"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nuevo / Editar Socio */}
      {showModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">
                  {isEditing
                    ? "Editar datos del socio"
                    : "Registrar nuevo socio"}
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                ></button>
              </div>

              <form onSubmit={handleModalSubmit}>
                <div
                  className="modal-body p-4"
                  style={{ maxHeight: "75vh", overflowY: "auto" }}
                >
                  <div className="row g-3">
                    <div className="col-12 col-md-4">
                      <label className="form-label small fw-bold">
                        Categoría *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={newMember.category}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            category: e.target.value,
                          })
                        }
                      >
                        <option value="general">Socio General</option>
                        <option value="cadete">Cadete / Juvenil</option>
                        <option value="familiar">Grupo Familiar</option>
                        <option value="vitalicio">Socio Vitalicio</option>
                        <option value="honorario">Socio Honorario</option>
                      </select>
                    </div>

                    <div className="col-12 col-md-4">
                      <label className="form-label small fw-bold">
                        N° Socio
                      </label>
                      <input
                        type="number"
                        placeholder="Automático"
                        className="form-control form-control-sm"
                        value={newMember.memberNumber}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            memberNumber: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="col-12 col-md-4">
                      <label className="form-label small fw-bold">
                        Fecha de Ingreso *
                      </label>
                      <input
                        type="date"
                        required
                        className="form-control form-control-sm"
                        value={newMember.createdAt}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            createdAt: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Nombre *
                      </label>
                      <input
                        type="text"
                        required
                        className="form-control form-control-sm"
                        value={newMember.firstName}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            firstName: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Apellido *
                      </label>
                      <input
                        type="text"
                        required
                        className="form-control form-control-sm"
                        value={newMember.lastName}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            lastName: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="col-4">
                      <label className="form-label small fw-bold">DNI *</label>
                      <input
                        type="text"
                        required
                        className="form-control form-control-sm"
                        value={newMember.dni}
                        onChange={(e) =>
                          setNewMember({ ...newMember, dni: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-4">
                      <label className="form-label small fw-bold">CUIT</label>
                      <input
                        type="text"
                        placeholder="Opcional"
                        className="form-control form-control-sm"
                        value={newMember.cuit}
                        onChange={(e) =>
                          setNewMember({ ...newMember, cuit: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-4">
                      <label className="form-label small fw-bold">
                        Fecha de Nacimiento
                      </label>
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={newMember.birthDate}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            birthDate: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Teléfono *
                      </label>
                      <input
                        type="text"
                        required
                        className="form-control form-control-sm"
                        value={newMember.phone}
                        onChange={(e) =>
                          setNewMember({ ...newMember, phone: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-6">
                      <label className="form-label small fw-bold">Email</label>
                      <input
                        type="email"
                        className="form-control form-control-sm"
                        value={newMember.email}
                        onChange={(e) =>
                          setNewMember({ ...newMember, email: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Domicilio
                      </label>
                      <input
                        type="text"
                        placeholder="Calle, número, barrio o localidad"
                        className="form-control form-control-sm"
                        value={newMember.address}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            address: e.target.value,
                          })
                        }
                      />
                    </div>

                    {/* Foto */}
                    <div className="col-12 border-top pt-3">
                      <label className="form-label small fw-bold d-block">
                        Foto del rostro
                      </label>
                      <div className="d-flex align-items-center gap-3">
                        {photoPreview && (
                          <img
                            src={photoPreview}
                            alt="Vista previa"
                            className="rounded-circle object-fit-cover border"
                            style={{ width: "50px", height: "50px" }}
                          />
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="form-control form-control-sm"
                          onChange={handlePhotoChange}
                        />
                      </div>
                    </div>

                    {/* Cadete */}
                    {newMember.category === "cadete" && (
                      <div className="col-12 bg-light p-3 rounded-2 border mt-3">
                        <h6 className="fw-bold mb-2">
                          Datos del tutor / Responsable
                        </h6>
                        <div className="row g-2">
                          <div className="col-6">
                            <label className="form-label small">
                              Nombre completo
                            </label>
                            <input
                              type="text"
                              required
                              className="form-control form-control-sm"
                              value={newMember.tutorInfo.fullName}
                              onChange={(e) =>
                                setNewMember({
                                  ...newMember,
                                  tutorInfo: {
                                    ...newMember.tutorInfo,
                                    fullName: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                          <div className="col-6">
                            <label className="form-label small">DNI</label>
                            <input
                              type="text"
                              required
                              className="form-control form-control-sm"
                              value={newMember.tutorInfo.dni}
                              onChange={(e) =>
                                setNewMember({
                                  ...newMember,
                                  tutorInfo: {
                                    ...newMember.tutorInfo,
                                    dni: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                          <div className="col-6">
                            <label className="form-label small">Teléfono</label>
                            <input
                              type="text"
                              required
                              className="form-control form-control-sm"
                              value={newMember.tutorInfo.phone}
                              onChange={(e) =>
                                setNewMember({
                                  ...newMember,
                                  tutorInfo: {
                                    ...newMember.tutorInfo,
                                    phone: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                          <div className="col-6">
                            <label className="form-label small">Vínculo</label>
                            <select
                              className="form-select form-select-sm"
                              value={newMember.tutorInfo.relationship}
                              onChange={(e) =>
                                setNewMember({
                                  ...newMember,
                                  tutorInfo: {
                                    ...newMember.tutorInfo,
                                    relationship: e.target.value,
                                  },
                                })
                              }
                            >
                              <option value="Padre/Madre">Padre/Madre</option>
                              <option value="Tutor Legal">Tutor legal</option>
                              <option value="Otro">Otro</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Familiar */}
                    {newMember.category === "familiar" && (
                      <div className="col-12 bg-light p-3 rounded-2 border mt-3">
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <h6 className="fw-bold mb-0">
                            Integrantes familiares
                          </h6>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-dark"
                            onClick={addFamilyMember}
                          >
                            + Agregar integrante
                          </button>
                        </div>
                        {newMember.familyMembers.length === 0 ? (
                          <p className="text-muted small mb-0">
                            No se agregaron familiares.
                          </p>
                        ) : (
                          newMember.familyMembers.map((fam, index) => (
                            <div
                              key={index}
                              className="row g-2 align-items-end mb-2 border-bottom pb-2"
                            >
                              <div className="col-3">
                                <label className="form-label small mb-1">
                                  Nombre
                                </label>
                                <input
                                  type="text"
                                  required
                                  className="form-control form-control-sm"
                                  value={fam.fullName}
                                  onChange={(e) =>
                                    updateFamilyMember(
                                      index,
                                      "fullName",
                                      e.target.value,
                                    )
                                  }
                                />
                              </div>
                              <div className="col-3">
                                <label className="form-label small mb-1">
                                  DNI
                                </label>
                                <input
                                  type="text"
                                  required
                                  className="form-control form-control-sm"
                                  value={fam.dni}
                                  onChange={(e) =>
                                    updateFamilyMember(
                                      index,
                                      "dni",
                                      e.target.value,
                                    )
                                  }
                                />
                              </div>
                              <div className="col-3">
                                <label className="form-label small mb-1">
                                  F. Nacimiento
                                </label>
                                <input
                                  type="date"
                                  className="form-control form-control-sm"
                                  value={fam.birthDate || ""}
                                  onChange={(e) =>
                                    updateFamilyMember(
                                      index,
                                      "birthDate",
                                      e.target.value,
                                    )
                                  }
                                />
                              </div>
                              <div className="col-2">
                                <label className="form-label small mb-1">
                                  Vínculo
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={fam.relationship}
                                  onChange={(e) =>
                                    updateFamilyMember(
                                      index,
                                      "relationship",
                                      e.target.value,
                                    )
                                  }
                                />
                              </div>
                              <div className="col-1 text-end">
                                <button
                                  type="button"
                                  className="btn btn-outline-danger btn-sm w-100"
                                  onClick={() => removeFamilyMember(index)}
                                >
                                  &times;
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => {
                      setShowModal(false);
                      resetForm();
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-sm btn-dark px-3 fw-bold"
                  >
                    {submitting
                      ? "Guardando..."
                      : isEditing
                        ? "Actualizar Socio"
                        : "Registrar Socio"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {cardMember && (
        <MemberCardModal
          member={cardMember}
          addToast={addToast}
          onClose={() => setCardMember(null)}
        />
      )}

      {paymentsMember && (
        <MemberPaymentsModal
          member={paymentsMember}
          addToast={addToast}
          onClose={() => setPaymentsMember(null)}
          onPaid={fetchSocios}
        />
      )}

      {/* Modal Plan Obra */}
      {showPlanModal && selectedMember && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.65)", zIndex: 1060 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-dark text-white">
                <h5 className="modal-title fw-bold">
                  Plan Anticipado / Aporte Obras
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowPlanModal(false)}
                ></button>
              </div>

              <form onSubmit={handlePlanSubmit}>
                <div className="modal-body p-4">
                  <p className="small mb-3">
                    Socio:{" "}
                    <strong>
                      {selectedMember.first_name} {selectedMember.last_name}
                    </strong>{" "}
                    (DNI: {selectedMember.dni})
                  </p>

                  <div className="mb-3">
                    <label className="form-label small fw-bold">
                      Motivo / Obra *
                    </label>
                    <input
                      type="text"
                      required
                      className="form-control form-control-sm"
                      value={planForm.planName}
                      onChange={(e) =>
                        setPlanForm({ ...planForm, planName: e.target.value })
                      }
                    />
                  </div>

                  <div className="row g-2 mb-3">
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Cuotas adelantadas *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={planForm.months}
                        onChange={(e) => handleMonthsChange(e.target.value)}
                      >
                        <option value={3}>3 meses</option>
                        <option value={6}>6 meses (Semestre)</option>
                        <option value={12}>12 meses (1 Año)</option>
                        <option value={24}>24 meses (2 Años)</option>
                        <option value={36}>36 meses (3 Años)</option>
                        <option value={48}>48 meses (4 Años)</option>
                      </select>
                    </div>

                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Monto aportado ($) *
                      </label>
                      <input
                        type="number"
                        required
                        min={
                          planForm.isSpecialException
                            ? 1
                            : planForm.months * CUOTA_VALOR_ADMIN
                        }
                        className="form-control form-control-sm"
                        value={planForm.amountPaid}
                        onChange={(e) =>
                          setPlanForm({
                            ...planForm,
                            amountPaid: e.target.value,
                          })
                        }
                      />
                      <small
                        className="text-muted"
                        style={{ fontSize: "11px" }}
                      >
                        Mínimo regular: $
                        {(planForm.months * CUOTA_VALOR_ADMIN).toLocaleString(
                          "es-AR",
                        )}
                      </small>
                    </div>
                  </div>

                  <div className="form-check mb-2">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="checkException"
                      checked={planForm.isSpecialException}
                      onChange={(e) =>
                        setPlanForm({
                          ...planForm,
                          isSpecialException: e.target.checked,
                        })
                      }
                    />
                    <label
                      className="form-check-label small"
                      htmlFor="checkException"
                    >
                      Tarifa especial o bonificación autorizada por Comisión
                    </label>
                  </div>

                  {planForm.isSpecialException && (
                    <div className="mb-3">
                      <label className="form-label small fw-bold">
                        Motivo / N° de Acta *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Acta 142/2026 - Convenio especial"
                        className="form-control form-control-sm"
                        value={planForm.exceptionReason}
                        onChange={(e) =>
                          setPlanForm({
                            ...planForm,
                            exceptionReason: e.target.value,
                          })
                        }
                      />
                    </div>
                  )}

                  <div className="alert alert-info py-2 small mb-0">
                    Cubre hasta: <strong>{planForm.months} meses</strong>.
                    Vencimiento recalculado automáticamente.
                  </div>
                </div>

                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowPlanModal(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingPlan}
                    className="btn btn-sm btn-primary fw-bold px-3"
                  >
                    {savingPlan ? "Guardando..." : "Confirmar Plan"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal Difundir Proyecto */}
      {showCampaignModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.65)", zIndex: 1060 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">
                  Difundir proyecto / obra
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowCampaignModal(false)}
                ></button>
              </div>
              <form onSubmit={handleBroadcastSubmit}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-bold">
                      Asunto del Email *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej: Sumate a la Iluminación Cancha 3 / Campaña Metro Cuadrado"
                      className="form-control form-control-sm"
                      value={campaignData.title}
                      onChange={(e) =>
                        setCampaignData({
                          ...campaignData,
                          title: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-bold">
                      Objetivo del proyecto
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Instalar reflectores LED profesionales para torneos nocturnos"
                      className="form-control form-control-sm"
                      value={campaignData.projectGoal}
                      onChange={(e) =>
                        setCampaignData({
                          ...campaignData,
                          projectGoal: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-bold">
                      Mensaje para la masa societaria *
                    </label>
                    <textarea
                      required
                      rows="4"
                      placeholder="Explicá en qué consiste la obra, el beneficio para el club y cómo colaborar..."
                      className="form-control form-control-sm"
                      value={campaignData.message}
                      onChange={(e) =>
                        setCampaignData({
                          ...campaignData,
                          message: e.target.value,
                        })
                      }
                    ></textarea>
                  </div>
                  <div className="mb-2">
                    <label className="form-label small fw-bold">
                      Enlace de acción / Más información
                    </label>
                    <input
                      type="url"
                      placeholder="https://..."
                      className="form-control form-control-sm"
                      value={campaignData.linkAction}
                      onChange={(e) =>
                        setCampaignData({
                          ...campaignData,
                          linkAction: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowCampaignModal(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={sendingBroadcast}
                    className="btn btn-sm btn-dark fw-bold px-3"
                  >
                    {sendingBroadcast
                      ? "Enviando correos..."
                      : "Enviar Comunicado"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
