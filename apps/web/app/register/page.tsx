import type { Metadata } from 'next';
import { Account } from '../../components/account';
export const metadata: Metadata = { title: 'Create account | Chess Coach' };
export default function RegisterPage() {
  return <Account mode="register" />;
}
