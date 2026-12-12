import 'server-only';
import { api } from './client';
import {
  AdminGroupsPage,
  AdminOverview,
  AdminUsersPage,
  AdminBookingList,
  Group,
  PassengerList,
} from './schemas';

export function getAdminOverview() {
  return api('/api/admin/overview', { schema: AdminOverview, auth: 'required' });
}

export function getAdminGroups(q: { status?: string; cursor?: string; limit?: number } = {}) {
  return api('/api/admin/groups', { query: q, schema: AdminGroupsPage, auth: 'required' });
}

/** The admin detail view reuses the public group endpoint (with the admin's token). */
export function getAdminGroup(id: string) {
  return api(`/api/groups/${encodeURIComponent(id)}`, { schema: Group, auth: 'required' });
}

export function getAdminPassengers(id: string) {
  return api(`/api/admin/groups/${encodeURIComponent(id)}/passengers`, {
    schema: PassengerList,
    auth: 'required',
  });
}

export function getAdminBookings(q: { status?: string; groupId?: string } = {}) {
  return api('/api/admin/bookings', { query: q, schema: AdminBookingList, auth: 'required' });
}

export function getAdminUsers(q: { cursor?: string; limit?: number } = {}) {
  return api('/api/admin/users', { query: q, schema: AdminUsersPage, auth: 'required' });
}
