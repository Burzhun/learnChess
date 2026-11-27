import type { Metadata } from 'next';
import { Account } from '../../components/account';
export const metadata: Metadata = { title: 'Log in | Chess Coach' };
export default function LoginPage() {
  return <Account mode="login" />;
}
