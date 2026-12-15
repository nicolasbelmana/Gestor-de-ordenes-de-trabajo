export type UserRole = "JEFE" | "SUPERVISOR" | "TECNICO";
export type WorkOrderState = "PREPARACION" | "PROCESO" | "TERMINADA";
export type WorkOrderPriority = "BAJA" | "MEDIA" | "ALTA" | "URGENTE";

export interface ChecklistItemContract {
  _id?: string;
  orden: number;
  instruccion: string;
  completado: boolean;
  completadoPor?: string;
  fechaCompletado?: string;
}

export interface InventoryItemContract {
  _id?: string;
  nombre: string;
  tipo: "MATERIAL" | "HERRAMIENTA";
  cantidad: number;
  unidad: string;
  condicion: "DISPONIBLE_USAR" | "FALTANTE_COMPRAR";
  estadoCompra: "NO_APLICA" | "PENDIENTE_COMPRA" | "COMPRADO";
  costoEstimado?: number;
  notas?: string;
}

export interface CreateWorkOrderContract {
  titulo: string;
  equipoSector: string;
  prioridad: WorkOrderPriority;
  descripcion: string;
  supervisorResponsable?: string;
  tecnicosAsignados: string[];
  checklist: Array<{ orden: number; instruccion: string; completado: boolean }>;
  materialesHerramientas: InventoryItemContract[];
  fechaProgramadaInicio?: string;
  fechaProgramadaFin?: string;
  duracionDias?: number;
}

export interface UserOptionContract {
  _id: string;
  nombre: string;
  email: string;
  rol: UserRole;
}

export type UpdateWorkOrderContract = Omit<
  Partial<CreateWorkOrderContract>,
  "supervisorResponsable" | "fechaProgramadaInicio" | "fechaProgramadaFin" | "duracionDias"
> & {
  supervisorResponsable?: string | null;
  fechaProgramadaInicio?: string | null;
  fechaProgramadaFin?: string | null;
  duracionDias?: number | null;
};

export interface AuthUserContract {
  id: string;
  nombre: string;
  email: string;
  rol: UserRole;
  activo: boolean;
}

export interface WorkOrderContract {
  _id: string;
  codigo: string;
  titulo: string;
  equipoSector: string;
  prioridad: WorkOrderPriority;
  descripcion: string;
  estado: WorkOrderState;
  fechaProgramadaInicio?: string;
  fechaProgramadaFin?: string;
  duracionDias?: number;
  googleCalendarEventId?: string;
  googleCalendarSyncEstado?: "no_configurado" | "sincronizado" | "error";
  googleCalendarError?: string;
  creador: string | { _id: string; nombre: string; rol: UserRole };
  supervisorResponsable?: string | { _id: string; nombre: string; rol: UserRole };
  tecnicosAsignados: Array<string | { _id: string; nombre: string; rol: UserRole }>;
  checklist: ChecklistItemContract[];
  materialesHerramientas: InventoryItemContract[];
  fotos?: Array<{ _id?: string; url: string; categoria: "ANTES" | "DESPUES"; descripcion?: string }>;
  comentarios?: Array<{ _id?: string; autor: string | { nombre: string }; mensaje: string; fecha: string }>;
  solicitudCambio?: {
    activa: boolean;
    estadoDestino?: "PROCESO" | "TERMINADA";
    solicitadoPor?: string;
    fechaSolicitud?: string;
    notaSolicitante?: string;
  };
  tiemposEtapa: {
    preparacionInicio: string;
    preparacionMs?: number;
    procesoInicio?: string;
    procesoMs?: number;
  };
  createdAt?: string;
}
