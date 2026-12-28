import { apiCall } from '../equipment/api';

export interface Resource {
  id: string;
  code: string;
  type: 'EQUIPMENT' | 'ROOM';
  name: string;
  location: string;
  description: string;
  capacity: number | null;
  visibility: 'VISIBLE' | 'HIDDEN';
  operationalStatus: 'IN_SERVICE' | 'OUT_OF_SERVICE';
  outOfServiceReason: string | null;
  version: number;
  // Equipment only, separate from the operational status (FR-02-04).
  usage?: 'RESERVED' | 'ON_LOAN' | null;
}

export interface ResourcePage {
  items: Resource[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ResourceFilters {
  search: string;
  type: string;
  visibility: string;
  status: string;
}

export interface ResourceFields {
  name: string;
  location: string;
  description: string;
  capacity: number | null;
}

export const listResources = (filters: ResourceFilters, page: number) =>
  apiCall<ResourcePage>(
    `/api/resources?${new URLSearchParams({ ...filters, page: String(page) })}`,
  );

const send = (method: string, path: string, body: object) =>
  apiCall<Resource>(`/api/resources${path}`, {
    method,
    body: JSON.stringify(body),
  });

export const createResource = (
  input: ResourceFields & { code: string; type: Resource['type'] },
) => send('POST', '', input);

// Each change sends the version on screen; an older one is a 409 (BR-17).
export const updateResource = (
  { id, version }: Resource,
  fields: ResourceFields,
) => send('PATCH', `/${id}`, { ...fields, expectedVersion: version });

export const setVisibility = (
  { id, version }: Resource,
  visibility: Resource['visibility'],
  note: string,
) =>
  send('POST', `/${id}/visibility`, {
    visibility,
    note,
    expectedVersion: version,
  });

export const setServiceStatus = (
  { id, version }: Resource,
  status: Resource['operationalStatus'],
  reason: string,
) =>
  send('POST', `/${id}/status`, { status, reason, expectedVersion: version });
