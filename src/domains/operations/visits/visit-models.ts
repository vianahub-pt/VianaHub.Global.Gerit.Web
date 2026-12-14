"use client";

/* ---------- Visit Types ---------- */

export interface VisitItem {
  id: number;
  visitId?: number;
  tenantId: number;
  clientId: number;
  vehicleId: number;
  employeeId: number;
  teamId: number;
  visitDate: string;
  statusDefinitionId?: number;
  statusDefinitionName?: string;
  statusDomainId?: number;
  statusDomainName?: string;
  notes?: string | null;
  isActive: boolean;
  active?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface VisitFormState {
  clientId: number;
  vehicleId: number;
  employeeId: number;
  teamId: number;
  visitDate: string;
  statusDefinitionId: number;
  statusDomainId: number;
  notes: string;
  isActive: boolean;
}

export const initialVisitFormState: VisitFormState = {
  clientId: 0,
  vehicleId: 0,
  employeeId: 0,
  teamId: 0,
  visitDate: "",
  statusDefinitionId: 0,
  statusDomainId: 0,
  notes: "",
  isActive: true,
};

export type VisitSortColumn =
  | "clientId"
  | "vehicleId"
  | "employeeId"
  | "teamId"
  | "visitDate"
  | "statusDefinitionName"
  | "isActive"
  | "createdAt";

export type VisitStatusFilter = "active" | "inactive" | "all";

export interface VisitsPagedResponse {
  items?: VisitItem[];
  data?: VisitItem[];
  totalItems?: number;
  pageNumber?: number;
  pageSize?: number;
  totalPages?: number;
}
