import type { Account, Role } from '../auth/api';
import { apiCall } from '../equipment/api';

export interface ManagedAccount extends Account {
  email: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export const listAccounts = () => apiCall<ManagedAccount[]>('/api/accounts');

const post = (path: string, body: object) =>
  apiCall<ManagedAccount>(`/api/accounts${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const createAccount = (input: {
  displayName: string;
  username: string;
  email: string;
  password: string;
  role: Role;
}) => post('', input);

export const setAccountStatus = (
  id: string,
  status: ManagedAccount['status'],
) => post(`/${id}/status`, { status });

export const resetPassword = (
  id: string,
  password: string,
  identityVerified: boolean,
) => post(`/${id}/password`, { password, identityVerified });
