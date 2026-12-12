'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { formatShortDateTime } from '@/lib/format';
import { formatPhone, maskPhone } from './admin-format';

export interface PassengerRow {
  key: string;
  fullName: string;
  passengerNames: string[] | null;
  seats: number;
  contactPhone: string | null;
  status: string;
  quoteDecision: string | null;
  joinedAt: string;
}

function PhoneCell({ phone, name }: { phone: string | null; name: string }) {
  const [shown, setShown] = useState(false);
  if (!phone) return <span className="text-gray-600">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="tabular-nums">{shown ? formatPhone(phone) : maskPhone(phone)}</span>
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-pressed={shown}
        aria-label={shown ? `Hide phone number of ${name}` : `Show phone number of ${name}`}
        className="grid size-9 place-items-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-navy-900"
      >
        {shown ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
      </button>
    </span>
  );
}

const DECISION: Record<string, string> = { CONFIRM: 'Confirmed', REJECT: 'Declined' };

/** Admin-only manifest. Phone numbers are masked until an admin chooses to reveal one. */
export function PassengerTable({ rows }: { rows: PassengerRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-sm">
        <caption className="sr-only">Passengers in this group</caption>
        <thead>
          <tr className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
            <th scope="col" className="px-3 py-2.5">
              Member
            </th>
            <th scope="col" className="px-3 py-2.5">
              Names as on ID
            </th>
            <th scope="col" className="px-3 py-2.5 text-right">
              Seats
            </th>
            <th scope="col" className="px-3 py-2.5">
              Phone
            </th>
            <th scope="col" className="px-3 py-2.5">
              Quote decision
            </th>
            <th scope="col" className="px-3 py-2.5">
              Joined
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {rows.map((r) => (
            <tr key={r.key} className="hover:bg-gray-50">
              <th scope="row" className="px-3 py-3 text-left font-semibold text-navy-900">
                {r.fullName}
                {r.status !== 'ACTIVE' ? (
                  <span className="ml-2 text-xs font-medium text-gray-600">
                    ({r.status.toLowerCase()})
                  </span>
                ) : null}
              </th>
              <td className="px-3 py-3 text-navy-900">
                {r.passengerNames?.length ? (
                  <ul className="space-y-0.5">
                    {r.passengerNames.map((n, i) => (
                      <li key={`${n}-${i}`}>{n}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-gray-600">Not submitted</span>
                )}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{r.seats}</td>
              <td className="px-3 py-2">
                <PhoneCell phone={r.contactPhone} name={r.fullName} />
              </td>
              <td className="px-3 py-3">
                {r.quoteDecision ? (
                  (DECISION[r.quoteDecision] ?? r.quoteDecision)
                ) : (
                  <span className="text-gray-600">Pending</span>
                )}
              </td>
              <td className="px-3 py-3 whitespace-nowrap text-gray-700">
                {formatShortDateTime(r.joinedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
