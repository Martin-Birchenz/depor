import { useEffect, useState, useCallback } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  getCanteenProducts,
  createCanteenProduct,
  updateCanteenProduct,
  getCanteenSales,
  getCanteenSummary,
  closeCanteenSession,
  recordCanteenSale,
} from "../../service/canteen.service";
import {
  getFootballPlayers,
  createFootballPlayer,
  updateFootballPlayer,
  deleteFootballPlayer,
  getFootballExpenses,
  createFootballExpense,
  closeFootballExpenses,
  getFootballTournaments,
  createFootballTournament,
  deleteFootballTournament,
  addPlayerToFootballTournament,
  removePlayerFromFootballTournament,
} from "../../service/football.service";
import { useToast } from "../../hooks/useToast";
import LoadingSpinner from "../../components/common/LoadingSpinner";

export default function AdminFutbol() {
  const { addToast } = useToast();
  const [activeTab, setActiveTab] = useState("cantina");

  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [loadingCantina, setLoadingCantina] = useState(true);
  const [cart, setCart] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("efectivo");
  const [submittingSale, setSubmittingSale] = useState(false);
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [dailySummary, setDailySummary] = useState(null);
  const [newProd, setNewProd] = useState({
    name: "",
    category: "comida",
    salePrice: "",
    stock: 0,
  });

  const [players, setPlayers] = useState([]);
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [divisionFilter, setDivisionFilter] = useState("todas");
  const [transferFilter, setTransferFilter] = useState("todos");
  const [insuranceFilter, setInsuranceFilter] = useState("todos");
  const [playerSearch, setPlayerSearch] = useState("");
  const [showPlayerModal, setShowPlayerModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [playerForm, setPlayerForm] = useState({
    firstName: "",
    lastName: "",
    dni: "",
    birthDate: "",
    phone: "",
    division: "primera",
    transferType: "fichado",
    transferClub: "",
    loanUntil: "",
    insuranceStatus: "pendiente_alta",
    insuranceValidUntil: "",
    notes: "",
  });

  // Pases y Listas por Torneo
  const [tournaments, setTournaments] = useState([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState(null);
  const [playerToAddId, setPlayerToAddId] = useState("");
  const [jerseyNumberInput, setJerseyNumberInput] = useState("");
  const [showTournamentModal, setShowTournamentModal] = useState(false);
  const [tournamentForm, setTournamentForm] = useState({
    name: "",
    season: new Date().getFullYear().toString(),
    maxPlayers: 30,
    notes: "",
  });

  const [expenses, setExpenses] = useState([]);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    concept: "",
    category: "policia",
    amount: "",
    paymentMethod: "efectivo",
    expenseDate: new Date().toISOString().split("T")[0],
    notes: "",
  });

  const loadAllData = useCallback(async () => {
    try {
      const [prodData, salesData, playersData, expensesData, tournamentsData] =
        await Promise.all([
          getCanteenProducts(),
          getCanteenSales(),
          getFootballPlayers(),
          getFootballExpenses(),
          getFootballTournaments().catch(() => []),
        ]);
      setProducts(prodData || []);
      setSales(salesData || []);
      setPlayers(playersData || []);
      setExpenses(expensesData || []);
      const tList = tournamentsData || [];
      setTournaments(tList);
      if (tList.length > 0) {
        setSelectedTournamentId((prev) =>
          tList.some((t) => t.id === prev) ? prev : tList[0].id,
        );
      } else {
        setSelectedTournamentId(null);
      }
    } catch (error) {
      console.error("Error cargando datos de Fútbol:", error);
    } finally {
      setLoadingCantina(false);
      setLoadingPlayers(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const addToCart = (product) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          salePrice: Number(product.sale_price || product.salePrice),
          quantity: 1,
        },
      ];
    });
  };

  const removeFromCart = (id) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const cartTotal = cart.reduce(
    (acc, item) => acc + item.salePrice * item.quantity,
    0,
  );

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setSubmittingSale(true);
    try {
      await recordCanteenSale({
        paymentMethod,
        items: cart.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
        })),
      });
      setCart([]);
      loadAllData();
      addToast("Venta registrada con éxito", "success");
    } catch {
      addToast("Error al registrar la venta.", "error");
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleOpenSummary = async () => {
    try {
      const data = await getCanteenSummary();
      setDailySummary(data);
      setShowSummaryModal(true);
    } catch {
      addToast("Error al obtener resumen de la jornada", "error");
    }
  };

  const expenseCategoryLabels = {
    policia: "Seguridad / Policía",
    seguro_social: "Pago Seguro Social",
    viajes: "Viajes / Traslados",
    arbitraje: "Arbitraje / Liga",
    mercaderia: "Mercadería Cantina",
    otros: "Otros Gastos",
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    const parts = String(dateStr).split("T")[0].split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
  };

  const totalIngresos = sales.reduce(
    (acc, s) => acc + Number(s.total_amount || s.totalAmount || 0),
    0,
  );
  const totalEgresos = expenses.reduce(
    (acc, e) => acc + Number(e.amount || 0),
    0,
  );
  const balanceNeto = totalIngresos - totalEgresos;

  const generateSessionPDF = (isFinalClose = false) => {
    const doc = new jsPDF();
    const now = new Date();
    const fechaStr = now.toLocaleDateString("es-AR");
    const horaStr = now.toLocaleTimeString("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const ingresosBrutos = Number(
      dailySummary?.summary?.total ?? totalIngresos,
    );
    const netoFinal = ingresosBrutos - totalEgresos;

    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("Club Deportivo Nogoyá - Subcomisión de Fútbol", 14, 18);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(90);
    doc.text(
      `${isFinalClose ? "Cierre Oficial de Jornada" : "Resumen Parcial de Jornada"} | Fecha: ${fechaStr} - ${horaStr} hs`,
      14,
      25,
    );
    doc.setTextColor(0);

    autoTable(doc, {
      startY: 32,
      head: [["Ingresos Brutos", "Gastos Operativos", "Saldo Neto Final"]],
      body: [
        [
          `+$${ingresosBrutos.toLocaleString("es-AR")}`,
          `-$${totalEgresos.toLocaleString("es-AR")}`,
          `$${netoFinal.toLocaleString("es-AR")}`,
        ],
      ],
      theme: "grid",
      headStyles: { fillColor: [33, 37, 41], halign: "center" },
      bodyStyles: {
        halign: "center",
        fontStyle: "bold",
        fontSize: 11,
      },
    });

    let nextY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("Detalle de Ventas Despachadas (Cantina y Eventos)", 14, nextY);

    const salesRows =
      dailySummary?.items?.length > 0
        ? dailySummary.items.map((it) => [
            it.name,
            `${it.total_qty} u.`,
            `$${Number(it.total_amount).toLocaleString("es-AR")}`,
          ])
        : [["Sin ventas registradas en esta jornada", "-", "$0"]];

    autoTable(doc, {
      startY: nextY + 4,
      head: [["Artículo / Evento", "Cantidad", "Recaudado"]],
      body: salesRows,
      theme: "striped",
      headStyles: { fillColor: [25, 135, 84] },
      columnStyles: {
        1: { halign: "center" },
        2: { halign: "right" },
      },
    });

    nextY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("Detalle de Gastos Operativos", 14, nextY);

    const expenseRows =
      expenses.length > 0
        ? expenses.map((exp) => [
            formatDate(exp.expense_date),
            expenseCategoryLabels[exp.category] || exp.category,
            exp.concept,
            exp.payment_method,
            `-$${Number(exp.amount).toLocaleString("es-AR")}`,
          ])
        : [["-", "-", "Sin egresos registrados en esta jornada", "-", "$0"]];

    autoTable(doc, {
      startY: nextY + 4,
      head: [["Fecha", "Rubro", "Concepto", "Pago", "Monto"]],
      body: expenseRows,
      theme: "striped",
      headStyles: { fillColor: [220, 53, 69] },
      columnStyles: {
        4: { halign: "right" },
      },
    });

    const fileDate = now.toISOString().split("T")[0];
    doc.save(`Jornada_Futbol_${fileDate}.pdf`);
  };

  const handleCloseSession = async () => {
    const confirmClose = window.confirm(
      "¿Cerrar la jornada actual de Fútbol? Se descargará el PDF resumen y se reiniciarán tanto la caja de cantina/ventas como los gastos operativos.",
    );
    if (!confirmClose) return;

    try {
      generateSessionPDF(true);
      await Promise.all([closeCanteenSession(), closeFootballExpenses()]);
      setShowSummaryModal(false);
      loadAllData();
      addToast(
        "Jornada cerrada exitosamente. PDF descargado y balance reiniciado.",
        "success",
      );
    } catch {
      addToast("Error al cerrar la jornada.", "error");
    }
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setNewProd({ name: "", category: "comida", salePrice: "", stock: 0 });
    setShowProductModal(true);
  };

  const openEditProductModal = (e, prod) => {
    e.stopPropagation();
    setEditingProduct(prod);
    setNewProd({
      name: prod.name,
      category: prod.category || "comida",
      salePrice: prod.sale_price ?? prod.salePrice ?? "",
      stock: prod.stock ?? 0,
    });
    setShowProductModal(true);
  };

  const handleDeactivateProduct = async (e, prod) => {
    e.stopPropagation();
    if (!window.confirm(`¿Quitar "${prod.name}" del mostrador?`)) return;
    try {
      await updateCanteenProduct(prod.id, { isActive: false });
      setCart((prev) => prev.filter((item) => item.id !== prod.id));
      loadAllData();
      addToast("Producto quitado del mostrador", "success");
    } catch {
      addToast("Error al quitar producto.", "error");
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: newProd.name,
        category: newProd.category,
        salePrice: Number(newProd.salePrice),
        stock: Number(newProd.stock),
      };

      if (editingProduct) {
        await updateCanteenProduct(editingProduct.id, payload);
        addToast("Producto actualizado con éxito", "success");
      } else {
        await createCanteenProduct(payload);
        addToast("Producto / Evento cargado con éxito", "success");
      }

      setShowProductModal(false);
      setEditingProduct(null);
      setNewProd({ name: "", category: "comida", salePrice: "", stock: 0 });
      loadAllData();
    } catch {
      addToast("Error al guardar producto.", "error");
    }
  };

  const openNewPlayerModal = () => {
    setEditingPlayer(null);
    setPlayerForm({
      firstName: "",
      lastName: "",
      dni: "",
      birthDate: "",
      phone: "",
      division: "primera",
      transferType: "fichado",
      transferClub: "",
      loanUntil: "",
      insuranceStatus: "pendiente_alta",
      insuranceValidUntil: "",
      notes: "",
    });
    setShowPlayerModal(true);
  };

  const openEditPlayerModal = (player) => {
    setEditingPlayer(player);
    setPlayerForm({
      firstName: player.first_name || "",
      lastName: player.last_name || "",
      dni: player.dni || "",
      birthDate: player.birth_date ? player.birth_date.split("T")[0] : "",
      phone: player.phone || "",
      division: player.division || "primera",
      transferType: player.transfer_type || "fichado",
      transferClub: player.transfer_club || "",
      loanUntil: player.loan_until ? player.loan_until.split("T")[0] : "",
      insuranceStatus: player.insurance_status || "pendiente_alta",
      insuranceValidUntil: player.insurance_valid_until
        ? player.insurance_valid_until.split("T")[0]
        : "",
      notes: player.notes || "",
    });
    setShowPlayerModal(true);
  };

  const handlePlayerSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...playerForm,
        transferClub:
          playerForm.transferType === "prestamo"
            ? playerForm.transferClub.trim() || null
            : null,
        loanUntil:
          playerForm.transferType === "prestamo" && playerForm.loanUntil
            ? playerForm.loanUntil
            : null,
      };
      if (editingPlayer) {
        await updateFootballPlayer(editingPlayer.id, payload);
        addToast("Ficha del jugador actualizada", "success");
      } else {
        await createFootballPlayer(payload);
        addToast("Jugador incorporado al plantel", "success");
      }
      setShowPlayerModal(false);
      loadAllData();
    } catch {
      addToast("Error al guardar datos del jugador", "error");
    }
  };

  const handleQuickTransferChange = async (player, newType) => {
    try {
      await updateFootballPlayer(player.id, {
        ...player,
        firstName: player.first_name,
        lastName: player.last_name,
        birthDate: player.birth_date ? player.birth_date.split("T")[0] : null,
        transferType: newType,
        transferClub:
          newType === "prestamo" ? player.transfer_club || null : null,
        loanUntil:
          newType === "prestamo" && player.loan_until
            ? player.loan_until.split("T")[0]
            : null,
        insuranceValidUntil: player.insurance_valid_until
          ? player.insurance_valid_until.split("T")[0]
          : null,
      });
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === player.id
            ? {
                ...p,
                transfer_type: newType,
                transfer_club: newType === "prestamo" ? p.transfer_club : null,
                loan_until: newType === "prestamo" ? p.loan_until : null,
              }
            : p,
        ),
      );
      addToast(
        newType === "prestamo"
          ? "Jugador marcado como A Préstamo"
          : "Jugador marcado como Fichado",
        "success",
      );
    } catch {
      addToast("Error al actualizar el tipo de pase", "error");
    }
  };

  const handleCreateTournament = async (e) => {
    e.preventDefault();
    try {
      const created = await createFootballTournament(tournamentForm);
      setShowTournamentModal(false);
      setTournamentForm({
        name: "",
        season: new Date().getFullYear().toString(),
        maxPlayers: 30,
        notes: "",
      });
      await loadAllData();
      if (created?.id) setSelectedTournamentId(created.id);
      addToast("Torneo / lista creado con éxito", "success");
    } catch (err) {
      addToast(err.response?.data?.message || "Error al crear torneo", "error");
    }
  };

  const handleDeleteTournament = async (id) => {
    if (!window.confirm("¿Eliminar este torneo y su lista de jugadores?"))
      return;
    try {
      await deleteFootballTournament(id);
      loadAllData();
      addToast("Torneo eliminado", "success");
    } catch {
      addToast("Error al eliminar torneo", "error");
    }
  };

  const handleAddPlayerToTournament = async (e) => {
    e.preventDefault();
    if (!selectedTournamentId || !playerToAddId) return;
    try {
      await addPlayerToFootballTournament(selectedTournamentId, {
        playerId: Number(playerToAddId),
        jerseyNumber: jerseyNumberInput ? Number(jerseyNumberInput) : null,
      });
      setPlayerToAddId("");
      setJerseyNumberInput("");
      loadAllData();
      addToast("Jugador incorporado a la lista", "success");
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo agregar a la lista",
        "error",
      );
    }
  };

  const handleRemovePlayerFromTournament = async (tournamentId, playerId) => {
    try {
      await removePlayerFromFootballTournament(tournamentId, playerId);
      loadAllData();
      addToast("Jugador quitado de la lista", "success");
    } catch {
      addToast("Error al quitar jugador de la lista", "error");
    }
  };

  const generateTournamentPDF = (tournament) => {
    if (!tournament) return;
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    const now = new Date();
    const fechaStr = now.toLocaleDateString("es-AR");

    doc.setFontSize(15);
    doc.setFont("helvetica", "bold");
    doc.text(
      `Club Deportivo Nogoyá - Lista de Buena Fe: ${tournament.name}`,
      14,
      15,
    );

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Temporada: ${tournament.season || "-"} | Convocados: ${(tournament.players || []).length} / ${tournament.max_players} | Emitido: ${fechaStr}`,
      14,
      21,
    );

    const rows = (tournament.players || []).map((p, idx) => [
      idx + 1,
      p.jersey_number ? `#${p.jersey_number}` : "-",
      `${p.last_name}, ${p.first_name}`,
      p.dni || "-",
      formatDate(p.birth_date),
      p.division === "sub23" ? "Sub-23" : "Primera",
      p.transfer_type === "prestamo"
        ? `A préstamo${p.transfer_club ? ` (${p.transfer_club})` : ""}`
        : "Fichado",
      p.transfer_type === "prestamo" && p.loan_until
        ? formatDate(p.loan_until)
        : "-",
    ]);

    autoTable(doc, {
      startY: 25,
      head: [
        [
          "#",
          "Cam.",
          "Apellido y Nombre",
          "DNI",
          "F. Nac.",
          "División",
          "Pase / Vínculo",
          "Vto. Préstamo",
        ],
      ],
      body:
        rows.length > 0
          ? rows
          : [
              [
                "-",
                "-",
                "Sin jugadores cargados en esta lista",
                "-",
                "-",
                "-",
                "-",
                "-",
              ],
            ],
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: {
        fillColor: [20, 20, 20],
        textColor: 255,
        fontStyle: "bold",
      },
    });

    const safeName = tournament.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "_")
      .replace(/^_|_$/g, "");
    doc.save(
      `Lista_${safeName || "Torneo"}_${now.toISOString().split("T")[0]}.pdf`,
    );
    addToast(`PDF de "${tournament.name}" descargado`, "success");
  };

  const handleQuickInsuranceChange = async (player, newStatus) => {
    try {
      await updateFootballPlayer(player.id, {
        ...player,
        firstName: player.first_name,
        lastName: player.last_name,
        birthDate: player.birth_date ? player.birth_date.split("T")[0] : null,
        transferType: player.transfer_type || "fichado",
        transferClub: player.transfer_club || null,
        loanUntil: player.loan_until ? player.loan_until.split("T")[0] : null,
        insuranceStatus: newStatus,
        insuranceValidUntil: player.insurance_valid_until
          ? player.insurance_valid_until.split("T")[0]
          : null,
      });
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === player.id ? { ...p, insurance_status: newStatus } : p,
        ),
      );
      addToast("Estado de seguro actualizado", "success");
    } catch {
      addToast("Error al actualizar estado de seguro", "error");
    }
  };

  const handleDeletePlayer = async (id) => {
    if (!window.confirm("¿Eliminar definitivamente este jugador del registro?"))
      return;
    try {
      await deleteFootballPlayer(id);
      loadAllData();
      addToast("Jugador eliminado", "success");
    } catch {
      addToast("Error al eliminar jugador", "error");
    }
  };

  const handleCreateExpense = async (e) => {
    e.preventDefault();
    try {
      await createFootballExpense(expenseForm);
      setShowExpenseModal(false);
      setExpenseForm({
        concept: "",
        category: "policia",
        amount: "",
        paymentMethod: "efectivo",
        expenseDate: new Date().toISOString().split("T")[0],
        notes: "",
      });
      loadAllData();
      addToast("Egreso registrado en caja de Fútbol", "success");
    } catch {
      addToast("Error al registrar egreso", "error");
    }
  };

  const filteredPlayers = players.filter((p) => {
    const fullName = `${p.first_name} ${p.last_name}`.toLowerCase();
    const matchesSearch =
      fullName.includes(playerSearch.toLowerCase()) ||
      String(p.dni).includes(playerSearch);
    const matchesDiv =
      divisionFilter === "todas" || p.division === divisionFilter;
    const matchesIns =
      insuranceFilter === "todos" || p.insurance_status === insuranceFilter;
    const currentTransfer = p.transfer_type || "fichado";
    const matchesTransfer =
      transferFilter === "todos" || currentTransfer === transferFilter;
    return matchesSearch && matchesDiv && matchesIns && matchesTransfer;
  });

  const activeTournament =
    tournaments.find((t) => t.id === selectedTournamentId) ||
    tournaments[0] ||
    null;

  const assignedPlayerIds = new Set(
    (activeTournament?.players || []).map((p) => p.player_id),
  );
  const availablePlayersForTournament = players.filter(
    (p) => !assignedPlayerIds.has(p.id),
  );

  const pendientesAlta = players.filter(
    (p) => p.insurance_status === "pendiente_alta",
  ).length;
  const pendientesBaja = players.filter(
    (p) => p.insurance_status === "baja_solicitada",
  ).length;

  const insuranceBadges = {
    activo: { label: "Seguro Activo", cls: "bg-success" },
    pendiente_alta: { label: "Pendiente Alta", cls: "bg-warning text-dark" },
    baja_solicitada: { label: "Dar de Baja", cls: "bg-danger" },
    inactivo: { label: "Baja / Inactivo", cls: "bg-secondary" },
  };

  return (
    <div>
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
        <div>
          <h2 className="fw-bold mb-1">Subcomisión de Fútbol</h2>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button
            className="btn btn-outline-danger btn-sm fw-bold px-3"
            onClick={() => setShowExpenseModal(true)}
          >
            Registrar Gasto
          </button>
          <button
            className="btn btn-dark btn-sm fw-bold px-3"
            onClick={handleOpenSummary}
          >
            Resumen / Cierre de Jornada
          </button>
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-12 col-md-4">
          <div className="card border-0 shadow-sm p-3 bg-white">
            <span className="text-muted small fw-bold text-uppercase">
              Ingresos Cantina y Eventos
            </span>
            <h3 className="fw-bold text-success mt-1 mb-0">
              +${totalIngresos.toLocaleString("es-AR")}
            </h3>
            <small className="text-muted">
              {sales.length} ventas registradas
            </small>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="card border-0 shadow-sm p-3 bg-white">
            <span className="text-muted small fw-bold text-uppercase">
              Gastos Operativos
            </span>
            <h3 className="fw-bold text-danger mt-1 mb-0">
              -${totalEgresos.toLocaleString("es-AR")}
            </h3>
            <small className="text-muted">
              {expenses.length} egresos en jornada
            </small>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="card border-0 shadow-sm p-3 bg-white">
            <span className="text-muted small fw-bold text-uppercase">
              Saldo Neto en Caja Fútbol
            </span>
            <h3
              className={`fw-bold mt-1 mb-0 ${
                balanceNeto >= 0 ? "text-dark" : "text-danger"
              }`}
            >
              ${balanceNeto.toLocaleString("es-AR")}
            </h3>
            <small className="text-muted">
              Ingresos menos egresos del turno
            </small>
          </div>
        </div>
      </div>

      {/* Navegación por Pestañas */}
      <ul className="nav nav-tabs mb-4">
        <li className="nav-item">
          <button
            className={`nav-link fw-bold ${
              activeTab === "cantina" ? "active text-dark" : "text-muted"
            }`}
            onClick={() => setActiveTab("cantina")}
          >
            Cantina y Ventas Especiales
          </button>
        </li>
        <li className="nav-item">
          <button
            className={`nav-link fw-bold d-flex align-items-center gap-2 ${
              activeTab === "plantel" ? "active text-dark" : "text-muted"
            }`}
            onClick={() => setActiveTab("plantel")}
          >
            Plantel y Seguro Social
            {(pendientesAlta > 0 || pendientesBaja > 0) && (
              <span className="badge bg-warning text-dark">
                {pendientesAlta + pendientesBaja} trámites
              </span>
            )}
          </button>
        </li>
        <li className="nav-item">
          <button
            className={`nav-link fw-bold ${
              activeTab === "pases_listas" ? "active text-dark" : "text-muted"
            }`}
            onClick={() => setActiveTab("pases_listas")}
          >
            Pases y Listas por Torneo
          </button>
        </li>
        <li className="nav-item">
          <button
            className={`nav-link fw-bold ${
              activeTab === "gastos" ? "active text-dark" : "text-muted"
            }`}
            onClick={() => setActiveTab("gastos")}
          >
            Gastos
          </button>
        </li>
      </ul>

      {/* ==================== TAB 1: CANTINA Y EVENTOS ==================== */}
      {activeTab === "cantina" && (
        <div>
          <div className="d-flex justify-content-end mb-3">
            <button
              className="btn btn-outline-dark btn-sm fw-bold px-3"
              onClick={openNewProductModal}
            >
              + Agregar Producto
            </button>
          </div>

          <div className="row g-4">
            <div className="col-12 col-lg-7">
              <div className="card border-0 shadow-sm p-4 bg-white h-100">
                <h5 className="fw-bold mb-3">Mostrador y Ventas Especiales</h5>
                {loadingCantina ? (
                  <LoadingSpinner message="Cargando productos..." />
                ) : products.length === 0 ? (
                  <p className="text-muted small">
                    No hay productos ni eventos cargados.
                  </p>
                ) : (
                  <div className="row g-3">
                    {products.map((prod) => (
                      <div key={prod.id} className="col-6 col-md-4">
                        <div
                          role="button"
                          tabIndex={0}
                          className="btn btn-light border text-start w-100 p-3 h-100 d-flex flex-column justify-content-between"
                          style={{
                            opacity: prod.stock > 0 ? 1 : 0.65,
                            cursor: prod.stock > 0 ? "pointer" : "default",
                          }}
                          onClick={() => addToCart(prod)}
                        >
                          <div>
                            <div className="d-flex justify-content-between align-items-start gap-1 mb-1">
                              <div>
                                {prod.category === "evento" && (
                                  <span
                                    className="badge bg-warning text-dark"
                                    style={{ fontSize: "10px" }}
                                  >
                                    Evento
                                  </span>
                                )}
                              </div>
                              <div className="d-flex gap-1">
                                <button
                                  type="button"
                                  title="Editar precio o stock"
                                  className="btn btn-outline-secondary py-0 px-1"
                                  style={{ fontSize: "11px" }}
                                  onClick={(e) => openEditProductModal(e, prod)}
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  title="Quitar del mostrador"
                                  className="btn btn-outline-danger py-0 px-1"
                                  style={{ fontSize: "11px" }}
                                  onClick={(e) =>
                                    handleDeactivateProduct(e, prod)
                                  }
                                >
                                  &times;
                                </button>
                              </div>
                            </div>
                            <div className="fw-bold text-dark">{prod.name}</div>
                          </div>
                          <div className="mt-2 d-flex justify-content-between align-items-center w-100">
                            <span className="badge bg-dark">
                              $
                              {Number(
                                prod.sale_price || prod.salePrice,
                              ).toLocaleString("es-AR")}
                            </span>
                            <span
                              className={`small ${
                                prod.stock <= 0
                                  ? "text-danger fw-bold"
                                  : "text-muted"
                              }`}
                            >
                              Disp: {prod.stock}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="col-12 col-lg-5">
              <div className="card border-0 shadow-sm p-4 bg-white h-100 d-flex flex-column">
                <h5 className="fw-bold mb-3">Ticket Actual</h5>
                {cart.length === 0 ? (
                  <div className="text-center py-5 text-muted my-auto">
                    Seleccioná productos de la izquierda para cobrar.
                  </div>
                ) : (
                  <>
                    <div className="table-responsive flex-grow-1">
                      <table className="table table-sm align-middle">
                        <tbody>
                          {cart.map((item) => (
                            <tr key={item.id}>
                              <td className="fw-bold">{item.name}</td>
                              <td className="text-center">x{item.quantity}</td>
                              <td className="text-end fw-semibold">
                                $
                                {(
                                  item.salePrice * item.quantity
                                ).toLocaleString("es-AR")}
                              </td>
                              <td className="text-end">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link text-danger p-0"
                                  onClick={() => removeFromCart(item.id)}
                                >
                                  ✕
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="border-top pt-3 mt-3">
                      <div className="d-flex justify-content-between align-items-center mb-3">
                        <span className="fs-5 fw-bold">Total:</span>
                        <span className="fs-4 fw-bold text-success">
                          ${cartTotal.toLocaleString("es-AR")}
                        </span>
                      </div>

                      <div className="mb-3">
                        <label className="form-label small fw-bold">
                          Medio de Pago:
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                        >
                          <option value="efectivo">Efectivo</option>
                          <option value="transferencia">
                            Transferencia / QR
                          </option>
                          <option value="debito">Débito</option>
                        </select>
                      </div>

                      <button
                        type="button"
                        disabled={submittingSale}
                        className="btn btn-success w-100 py-2 fw-bold"
                        onClick={handleCheckout}
                      >
                        {submittingSale ? "Cobrando..." : "Registrar Cobro"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PLANTEL Y SEGURO SOCIAL ==================== */}
      {activeTab === "plantel" && (
        <div>
          <div className="card border-0 shadow-sm p-3 mb-4 bg-white">
            <div className="row g-3 align-items-center">
              <div className="col-12 col-md-3">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="Buscar jugador por nombre o DNI..."
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                />
              </div>
              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={divisionFilter}
                  onChange={(e) => setDivisionFilter(e.target.value)}
                >
                  <option value="todas">Todas las divisiones</option>
                  <option value="primera">Primera División</option>
                  <option value="sub23">Sub-23</option>
                </select>
              </div>
              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={transferFilter}
                  onChange={(e) => setTransferFilter(e.target.value)}
                >
                  <option value="todos">Todos los pases</option>
                  <option value="fichado">Fichados</option>
                  <option value="prestamo">A préstamo</option>
                </select>
              </div>
              <div className="col-6 col-md-3">
                <select
                  className="form-select form-select-sm"
                  value={insuranceFilter}
                  onChange={(e) => setInsuranceFilter(e.target.value)}
                >
                  <option value="todos">Todos los estados de seguro</option>
                  <option value="pendiente_alta">Pendiente de Alta</option>
                  <option value="activo">Seguro Activo</option>
                  <option value="baja_solicitada">Para dar de Baja</option>
                  <option value="inactivo">Inactivos / Baja</option>
                </select>
              </div>
              <div className="col-6 col-md-2 text-md-end">
                <button
                  className="btn btn-dark btn-sm fw-bold w-100"
                  onClick={openNewPlayerModal}
                >
                  + Alta Jugador
                </button>
              </div>
            </div>
          </div>

          <div className="card border-0 shadow-sm overflow-hidden bg-white">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light small text-uppercase">
                  <tr>
                    <th className="ps-3">Jugador</th>
                    <th>DNI / F. Nac</th>
                    <th>División</th>
                    <th>Pase</th>
                    <th>Estado Seguro Social</th>
                    <th>Cobertura hasta</th>
                    <th>Observaciones</th>
                    <th className="text-end pe-3">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingPlayers ? (
                    <LoadingSpinner message="Cargando plantel..." />
                  ) : filteredPlayers.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5 text-muted">
                        No hay jugadores registrados con ese filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredPlayers.map((player) => {
                      const badge =
                        insuranceBadges[player.insurance_status] ||
                        insuranceBadges.pendiente_alta;

                      return (
                        <tr key={player.id}>
                          <td className="ps-3">
                            <div className="fw-bold text-dark">
                              {player.last_name}, {player.first_name}
                            </div>
                            {player.phone && (
                              <small className="text-muted">
                                Tel: {player.phone}
                              </small>
                            )}
                          </td>
                          <td className="small">
                            <div>DNI: {player.dni}</div>
                            <div className="text-muted">
                              Nac: {formatDate(player.birth_date)}
                            </div>
                          </td>
                          <td>
                            <span className="badge bg-light text-dark border text-uppercase">
                              {player.division === "sub23"
                                ? "Sub-23"
                                : "Primera"}
                            </span>
                          </td>
                          <td className="small">
                            <span
                              className={`badge ${
                                player.transfer_type === "prestamo"
                                  ? "bg-info text-dark"
                                  : "bg-dark"
                              }`}
                            >
                              {player.transfer_type === "prestamo"
                                ? "A Préstamo"
                                : "Fichado"}
                            </span>
                            {player.transfer_type === "prestamo" && (
                              <div
                                className="text-muted mt-1"
                                style={{ fontSize: "11px" }}
                              >
                                {player.transfer_club || "Sin club"}
                                {player.loan_until
                                  ? ` · hasta ${formatDate(player.loan_until)}`
                                  : ""}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="small">
                            {formatDate(player.insurance_valid_until)}
                          </td>
                          <td className="small text-muted">
                            {player.notes || "-"}
                          </td>
                          <td className="text-end pe-3">
                            <div className="d-flex justify-content-end align-items-center gap-2">
                              <select
                                className="form-select form-select-sm w-auto py-0"
                                value={player.insurance_status}
                                onChange={(e) =>
                                  handleQuickInsuranceChange(
                                    player,
                                    e.target.value,
                                  )
                                }
                              >
                                <option value="pendiente_alta">
                                  Pendiente Alta
                                </option>
                                <option value="activo">Seguro Activo</option>
                                <option value="baja_solicitada">
                                  Solicitar Baja
                                </option>
                                <option value="inactivo">
                                  Baja Confirmada
                                </option>
                              </select>
                              <button
                                className="btn btn-outline-secondary btn-sm py-0 px-2"
                                onClick={() => openEditPlayerModal(player)}
                              >
                                Editar
                              </button>
                              <button
                                className="btn btn-outline-danger btn-sm py-0 px-2"
                                onClick={() => handleDeletePlayer(player.id)}
                              >
                                &times;
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: PASES Y LISTAS POR TORNEO ==================== */}
      {activeTab === "pases_listas" && (
        <div>
          <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-3 gap-2">
            <div className="d-flex flex-wrap gap-2">
              {tournaments.map((t) => {
                const count = (t.players || []).length;
                const isSelected = activeTournament?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`btn btn-sm fw-bold ${
                      isSelected ? "btn-dark" : "btn-outline-dark"
                    }`}
                    onClick={() => setSelectedTournamentId(t.id)}
                  >
                    {t.name}{" "}
                    <span className="badge bg-light text-dark ms-1">
                      {count}/{t.max_players}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm fw-bold px-3"
              onClick={() => setShowTournamentModal(true)}
            >
              + Nuevo Torneo / Lista
            </button>
          </div>

          {!activeTournament ? (
            <div className="card border-0 shadow-sm p-5 text-center bg-white text-muted">
              <p className="mb-3">
                Todavía no hay torneos cargados (ej. Copa, Torneo Libertad,
                Campeonato).
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-dark btn-sm fw-bold"
                  onClick={() => setShowTournamentModal(true)}
                >
                  Crear primer torneo
                </button>
              </div>
            </div>
          ) : (
            <div className="card border-0 shadow-sm p-4 bg-white">
              <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center border-bottom pb-3 mb-3 gap-2">
                <div>
                  <h5 className="fw-bold mb-1">
                    {activeTournament.name}{" "}
                    {activeTournament.season && (
                      <span className="text-muted fs-6 fw-normal">
                        ({activeTournament.season})
                      </span>
                    )}
                  </h5>
                  <small className="text-muted">
                    Cupo utilizado:{" "}
                    <strong>
                      {(activeTournament.players || []).length} /{" "}
                      {activeTournament.max_players}
                    </strong>{" "}
                    jugadores
                    {activeTournament.notes
                      ? ` · ${activeTournament.notes}`
                      : ""}
                  </small>
                </div>

                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline-success btn-sm fw-bold"
                    onClick={() => generateTournamentPDF(activeTournament)}
                  >
                    Descargar PDF Lista
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    onClick={() => handleDeleteTournament(activeTournament.id)}
                  >
                    Eliminar Torneo
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleAddPlayerToTournament}
                className="row g-2 align-items-end mb-4"
              >
                <div className="col-12 col-md-7">
                  <label className="form-label small fw-bold">
                    Agregar jugador del plantel a esta lista
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={playerToAddId}
                    onChange={(e) => setPlayerToAddId(e.target.value)}
                    disabled={
                      (activeTournament.players || []).length >=
                      activeTournament.max_players
                    }
                  >
                    <option value="">Seleccionar jugador...</option>
                    {availablePlayersForTournament.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.last_name}, {p.first_name} — DNI {p.dni} (
                        {p.transfer_type === "prestamo"
                          ? "A préstamo"
                          : "Fichado"}
                        )
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 col-md-2">
                  <label className="form-label small fw-bold">Camiseta</label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    placeholder="Ej: 9"
                    className="form-control form-control-sm"
                    value={jerseyNumberInput}
                    onChange={(e) => setJerseyNumberInput(e.target.value)}
                  />
                </div>
                <div className="col-6 col-md-3">
                  <button
                    type="submit"
                    className="btn btn-dark btn-sm fw-bold w-100"
                    disabled={
                      !playerToAddId ||
                      (activeTournament.players || []).length >=
                        activeTournament.max_players
                    }
                  >
                    + Sumar a Lista
                  </button>
                </div>
              </form>

              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead className="table-light small text-uppercase">
                    <tr>
                      <th>Cam.</th>
                      <th>Jugador</th>
                      <th>DNI / Nac.</th>
                      <th>División</th>
                      <th>Tipo de Pase</th>
                      <th>Vto. Préstamo</th>
                      <th className="text-end">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeTournament.players || []).length === 0 ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="text-center py-4 text-muted small"
                        >
                          Todavía no hay jugadores asignados a{" "}
                          {activeTournament.name}.
                        </td>
                      </tr>
                    ) : (
                      (activeTournament.players || []).map((tp) => (
                        <tr key={tp.player_id}>
                          <td className="fw-bold">
                            {tp.jersey_number ? `#${tp.jersey_number}` : "-"}
                          </td>
                          <td className="fw-bold">
                            {tp.last_name}, {tp.first_name}
                          </td>
                          <td className="small">
                            <div>DNI: {tp.dni}</div>
                            <div className="text-muted">
                              Nac: {formatDate(tp.birth_date)}
                            </div>
                          </td>
                          <td>
                            <span className="badge bg-light text-dark border text-uppercase">
                              {tp.division === "sub23" ? "Sub-23" : "Primera"}
                            </span>
                          </td>
                          <td>
                            <select
                              className="form-select form-select-sm w-auto py-0"
                              value={tp.transfer_type || "fichado"}
                              onChange={(e) =>
                                handleQuickTransferChange(
                                  {
                                    ...tp,
                                    id: tp.player_id,
                                  },
                                  e.target.value,
                                )
                              }
                            >
                              <option value="fichado">Fichado</option>
                              <option value="prestamo">A préstamo</option>
                            </select>
                            {tp.transfer_type === "prestamo" &&
                              tp.transfer_club && (
                                <div
                                  className="text-muted mt-1"
                                  style={{ fontSize: "11px" }}
                                >
                                  Club: {tp.transfer_club}
                                </div>
                              )}
                          </td>
                          <td className="small">
                            {tp.transfer_type === "prestamo" && tp.loan_until
                              ? formatDate(tp.loan_until)
                              : "-"}
                          </td>
                          <td className="text-end">
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm py-0 px-2"
                              onClick={() =>
                                handleRemovePlayerFromTournament(
                                  activeTournament.id,
                                  tp.player_id,
                                )
                              }
                            >
                              Quitar
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: GASTOS OPERATIVOS ==================== */}
      {activeTab === "gastos" && (
        <div className="card border-0 shadow-sm overflow-hidden bg-white">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase">
                <tr>
                  <th className="ps-3">Fecha</th>
                  <th>Rubro</th>
                  <th>Concepto / Detalle</th>
                  <th>Medio de Pago</th>
                  <th className="text-end pe-3">Monto</th>
                </tr>
              </thead>
              <tbody>
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="text-center py-5 text-muted">
                      No hay gastos registrados en la jornada actual.
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="ps-3 small">
                        {formatDate(exp.expense_date)}
                      </td>
                      <td>
                        <span className="badge bg-light text-dark border">
                          {expenseCategoryLabels[exp.category] || exp.category}
                        </span>
                      </td>
                      <td>
                        <div className="fw-bold">{exp.concept}</div>
                        {exp.notes && (
                          <small className="text-muted">{exp.notes}</small>
                        )}
                      </td>
                      <td className="small text-capitalize">
                        {exp.payment_method}
                      </td>
                      <td className="text-end pe-3 fw-bold text-danger">
                        -${Number(exp.amount).toLocaleString("es-AR")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== MODAL NUEVO TORNEO / LISTA ==================== */}
      {showTournamentModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">
                  Nuevo Torneo / Lista de Buena Fe
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowTournamentModal(false)}
                ></button>
              </div>
              <form onSubmit={handleCreateTournament}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-8">
                      <label className="form-label small fw-bold">
                        Nombre del Torneo / Copa *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Copa, Torneo Libertad, Campeonato"
                        className="form-control form-control-sm"
                        value={tournamentForm.name}
                        onChange={(e) =>
                          setTournamentForm({
                            ...tournamentForm,
                            name: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-4">
                      <label className="form-label small fw-bold">
                        Cupo Máximo *
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="200"
                        required
                        className="form-control form-control-sm"
                        value={tournamentForm.maxPlayers}
                        onChange={(e) =>
                          setTournamentForm({
                            ...tournamentForm,
                            maxPlayers: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Temporada / Año
                      </label>
                      <input
                        type="text"
                        placeholder="Ej: 2026 / Apertura"
                        className="form-control form-control-sm"
                        value={tournamentForm.season}
                        onChange={(e) =>
                          setTournamentForm({
                            ...tournamentForm,
                            season: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Observaciones
                      </label>
                      <input
                        type="text"
                        placeholder="Ej: Lista oficial liga"
                        className="form-control form-control-sm"
                        value={tournamentForm.notes}
                        onChange={(e) =>
                          setTournamentForm({
                            ...tournamentForm,
                            notes: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowTournamentModal(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-sm btn-dark fw-bold">
                    Crear Torneo
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL ALTA / EDICIÓN JUGADOR ==================== */}
      {showPlayerModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">
                  {editingPlayer
                    ? "Editar Jugador"
                    : "Alta de Jugador (Seguro Social y Pase)"}
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowPlayerModal(false)}
                ></button>
              </div>
              <form onSubmit={handlePlayerSubmit}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Nombre *
                      </label>
                      <input
                        type="text"
                        required
                        className="form-control form-control-sm"
                        value={playerForm.firstName}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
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
                        value={playerForm.lastName}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            lastName: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">DNI *</label>
                      <input
                        type="text"
                        required
                        className="form-control form-control-sm"
                        value={playerForm.dni}
                        onChange={(e) =>
                          setPlayerForm({ ...playerForm, dni: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Fecha Nacimiento
                      </label>
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={playerForm.birthDate}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            birthDate: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        División *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={playerForm.division}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            division: e.target.value,
                          })
                        }
                      >
                        <option value="primera">Primera División</option>
                        <option value="sub23">Sub-23</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Teléfono
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={playerForm.phone}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            phone: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Tipo de Pase *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={playerForm.transferType}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            transferType: e.target.value,
                          })
                        }
                      >
                        <option value="fichado">Fichado</option>
                        <option value="prestamo">A préstamo</option>
                      </select>
                    </div>
                    {playerForm.transferType === "prestamo" && (
                      <>
                        <div className="col-6">
                          <label className="form-label small fw-bold">
                            Club de Origen / Préstamo
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: Libertad"
                            className="form-control form-control-sm"
                            value={playerForm.transferClub}
                            onChange={(e) =>
                              setPlayerForm({
                                ...playerForm,
                                transferClub: e.target.value,
                              })
                            }
                          />
                        </div>
                        <div className="col-6">
                          <label className="form-label small fw-bold">
                            Vencimiento Préstamo
                          </label>
                          <input
                            type="date"
                            className="form-control form-control-sm"
                            value={playerForm.loanUntil}
                            onChange={(e) =>
                              setPlayerForm({
                                ...playerForm,
                                loanUntil: e.target.value,
                              })
                            }
                          />
                        </div>
                      </>
                    )}
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Estado Seguro Social
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={playerForm.insuranceStatus}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            insuranceStatus: e.target.value,
                          })
                        }
                      >
                        <option value="pendiente_alta">
                          Pendiente de Alta
                        </option>
                        <option value="activo">Seguro Activo</option>
                        <option value="baja_solicitada">Solicitar Baja</option>
                        <option value="inactivo">Baja Confirmada</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Vencimiento Póliza
                      </label>
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={playerForm.insuranceValidUntil}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            insuranceValidUntil: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Observaciones
                      </label>
                      <input
                        type="text"
                        placeholder="Ej: Pase habilitado, falta certificado médico..."
                        className="form-control form-control-sm"
                        value={playerForm.notes}
                        onChange={(e) =>
                          setPlayerForm({
                            ...playerForm,
                            notes: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowPlayerModal(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-sm btn-dark fw-bold">
                    Guardar Ficha
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL REGISTRAR GASTO ==================== */}
      {showExpenseModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-danger text-white">
                <h5 className="modal-title fw-bold">
                  Registrar Egreso de Fútbol
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowExpenseModal(false)}
                ></button>
              </div>
              <form onSubmit={handleCreateExpense}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Rubro *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={expenseForm.category}
                        onChange={(e) =>
                          setExpenseForm({
                            ...expenseForm,
                            category: e.target.value,
                          })
                        }
                      >
                        <option value="policia">Seguridad / Policía</option>
                        <option value="seguro_social">
                          Pago Seguro Social
                        </option>
                        <option value="viajes">
                          Viajes / Colectivo / Combustible
                        </option>
                        <option value="arbitraje">Arbitraje / Liga</option>
                        <option value="mercaderia">Mercadería Cantina</option>
                        <option value="otros">Otros Gastos</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Fecha *
                      </label>
                      <input
                        type="date"
                        required
                        className="form-control form-control-sm"
                        value={expenseForm.expenseDate}
                        onChange={(e) =>
                          setExpenseForm({
                            ...expenseForm,
                            expenseDate: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Concepto *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Adicional policía fecha 4 / Póliza seguro plantel"
                        className="form-control form-control-sm"
                        value={expenseForm.concept}
                        onChange={(e) =>
                          setExpenseForm({
                            ...expenseForm,
                            concept: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Monto ($) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        className="form-control form-control-sm"
                        value={expenseForm.amount}
                        onChange={(e) =>
                          setExpenseForm({
                            ...expenseForm,
                            amount: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Medio de Pago
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={expenseForm.paymentMethod}
                        onChange={(e) =>
                          setExpenseForm({
                            ...expenseForm,
                            paymentMethod: e.target.value,
                          })
                        }
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="transferencia">Transferencia</option>
                        <option value="debito">Débito</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowExpenseModal(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm btn-danger fw-bold"
                  >
                    Guardar Egreso
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL PRODUCTO / POLLADA ==================== */}
      {showProductModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">
                  {editingProduct
                    ? "Editar Ítem / Reponer Stock"
                    : "Nuevo Ítem de Cantina o Venta Especial"}
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowProductModal(false)}
                ></button>
              </div>
              <form onSubmit={handleSaveProduct}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Nombre *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Pollo asado c/ ensalada, Choripán, Gaseosa..."
                        className="form-control form-control-sm"
                        value={newProd.name}
                        onChange={(e) =>
                          setNewProd({ ...newProd, name: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Rubro *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={newProd.category}
                        onChange={(e) =>
                          setNewProd({ ...newProd, category: e.target.value })
                        }
                      >
                        <option value="comida">Comida</option>
                        <option value="bebida">Bebida</option>
                        <option value="evento">Ventas especiales</option>
                        <option value="kiosco">Kiosco</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Precio Venta ($) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        className="form-control form-control-sm"
                        value={newProd.salePrice}
                        onChange={(e) =>
                          setNewProd({ ...newProd, salePrice: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Cantidad / Stock Disponible
                      </label>
                      <input
                        type="number"
                        min="0"
                        className="form-control form-control-sm"
                        value={newProd.stock}
                        onChange={(e) =>
                          setNewProd({ ...newProd, stock: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowProductModal(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-sm btn-dark fw-bold">
                    {editingProduct ? "Guardar Cambios" : "Guardar"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL RESUMEN Y CIERRE ==================== */}
      {showSummaryModal && dailySummary && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-dark text-white">
                <h5 className="modal-title fw-bold">
                  Resumen y Cierre de Jornada - Fútbol
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowSummaryModal(false)}
                ></button>
              </div>
              <div className="modal-body p-4">
                <div className="row g-3 mb-4">
                  <div className="col-md-4">
                    <div className="p-3 bg-light rounded text-center border">
                      <span className="small text-muted fw-bold d-block">
                        INGRESOS BRUTOS
                      </span>
                      <span className="fs-5 fw-bold text-success">
                        +$
                        {Number(dailySummary.summary.total).toLocaleString(
                          "es-AR",
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="p-3 bg-light rounded text-center border">
                      <span className="small text-muted fw-bold d-block">
                        GASTOS OPERATIVOS
                      </span>
                      <span className="fs-5 fw-bold text-danger">
                        -${totalEgresos.toLocaleString("es-AR")}
                      </span>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="p-3 bg-light rounded text-center border">
                      <span className="small text-muted fw-bold d-block">
                        SALDO NETO FINAL
                      </span>
                      <span className="fs-5 fw-bold text-dark">
                        $
                        {(
                          Number(dailySummary.summary.total) - totalEgresos
                        ).toLocaleString("es-AR")}
                      </span>
                    </div>
                  </div>
                </div>

                <h6 className="fw-bold mb-2">Detalle de Ventas Despachadas</h6>
                {dailySummary.items.length === 0 ? (
                  <p className="text-muted small">
                    Sin ventas en esta jornada.
                  </p>
                ) : (
                  <div
                    className="table-responsive"
                    style={{ maxHeight: "200px" }}
                  >
                    <table className="table table-sm table-hover align-middle">
                      <thead className="table-light small">
                        <tr>
                          <th>Artículo / Evento</th>
                          <th className="text-center">Cantidad</th>
                          <th className="text-end">Recaudado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dailySummary.items.map((it, idx) => (
                          <tr key={idx}>
                            <td className="fw-bold">{it.name}</td>
                            <td className="text-center">{it.total_qty} u.</td>
                            <td className="text-end fw-semibold">
                              ${Number(it.total_amount).toLocaleString("es-AR")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="modal-footer bg-light d-flex justify-content-between">
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-danger fw-bold"
                    onClick={handleCloseSession}
                  >
                    Cerrar Jornada y Descargar PDF
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-dark fw-bold"
                    onClick={() => generateSessionPDF(false)}
                  >
                    Descargar PDF
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowSummaryModal(false)}
                >
                  Volver
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
