import 'server-only';
import { api } from './client';
import { BookingList, Group, GroupList, GroupMembers } from './schemas';

export interface SearchParamsInput {
  from: string;
  to: string;
  date: string;
  returnDate?: string | null;
  seats?: number | null;
  toleranceDays?: number | null;
}

export function searchGroups(q: SearchParamsInput) {
  return api('/api/groups/search', {
    query: {
      from: q.from,
      to: q.to,
      date: q.date,
      returnDate: q.returnDate,
      seats: q.seats,
      toleranceDays: q.toleranceDays,
    },
    schema: GroupList,
    auth: 'optional',
  });
}

export function getFeaturedGroups(limit = 6) {
  return api('/api/groups/featured', { query: { limit }, schema: GroupList });
}

export function getGroup(id: string) {
  return api(`/api/groups/${encodeURIComponent(id)}`, { schema: Group, auth: 'optional' });
}

export function getGroupMembers(id: string) {
  return api(`/api/groups/${encodeURIComponent(id)}/members`, {
    schema: GroupMembers,
    auth: 'optional',
  });
}

export function getMyGroups() {
  return api('/api/me/groups', { schema: GroupList, auth: 'required' });
}

export function getMyBookings() {
  return api('/api/me/bookings', { schema: BookingList, auth: 'required' });
}
