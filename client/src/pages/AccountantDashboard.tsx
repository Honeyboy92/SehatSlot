import { useState } from 'react';
import { Radio, BarChart3, CreditCard, Crown, RotateCcw, ScanLine, Ticket } from 'lucide-react';
import { api } from '../lib/api';
import { Container } from '../components/Layout';
import { PageHeader, StatCard, Tabs, useLoad } from '../components/ui';
import { PaymentsPanel, RefundsPanel, ReportsPanel, SubscriptionsPanel, VerifyPanel } from '../components/StaffPanels';
import { TokenPanel } from '../components/TokenPanel';
import { LiveQueuesPanel } from '../components/QueuePanels';
import { rs } from '../lib/format';

type Tab = 'queues' | 'tokens' | 'verify' | 'payments' | 'subscriptions' | 'refunds' | 'reports';

export default function AccountantDashboard() {
  const [tab, setTab] = useState<Tab>('payments');
  const summary = useLoad(() => api.get<{ summary: any }>('/staff/reports'));
  const s = summary.data?.summary;
  const reload = summary.reload;

  return (
    <Container className="py-8">
      <PageHeader title="Accountant dashboard" subtitle="Verify payments and tokens, manage refunds and track transactions." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Payments awaiting review" value={s?.paymentsPending ?? '-'} tone="amber" icon={<CreditCard className="h-5 w-5" />} />
        <StatCard label="Refunds owed" value={s ? rs(s.refundsPending) : '-'} tone="red" icon={<RotateCcw className="h-5 w-5" />} />
        <StatCard label="Net revenue" value={s ? rs(s.appointmentRevenue + s.subscriptionRevenue - s.refundsPaid) : '-'} icon={<BarChart3 className="h-5 w-5" />} />
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" />, count: s?.paymentsPending },
        { id: 'tokens', label: 'Tokens', icon: <Ticket className="h-4 w-4" /> },
        { id: 'verify', label: 'Verify token', icon: <ScanLine className="h-4 w-4" /> },
        { id: 'queues', label: 'Live queues', icon: <Radio className="h-4 w-4" /> },
        { id: 'subscriptions', label: 'Subscriptions', icon: <Crown className="h-4 w-4" /> },
        { id: 'refunds', label: 'Refunds', icon: <RotateCcw className="h-4 w-4" /> },
        { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
      ]} />
      <div className="mt-5">
        {tab === 'queues' && <LiveQueuesPanel />}
        {tab === 'tokens' && <TokenPanel onChange={reload} />}
        {tab === 'verify' && <VerifyPanel onChange={reload} />}
        {tab === 'payments' && <PaymentsPanel onChange={reload} />}
        {tab === 'subscriptions' && <SubscriptionsPanel onChange={reload} />}
        {tab === 'refunds' && <RefundsPanel onChange={reload} />}
        {tab === 'reports' && <ReportsPanel />}
      </div>
    </Container>
  );
}
