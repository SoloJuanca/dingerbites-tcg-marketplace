import { Suspense } from 'react';
import AcceptInvitation from './AcceptInvitation';

export const metadata = { title: 'Invitación de partner', robots: { index: false }, referrer: 'no-referrer' };

export default function InvitationPage() {
  return <Suspense><AcceptInvitation /></Suspense>;
}
