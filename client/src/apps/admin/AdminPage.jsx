import { useState } from 'react';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';
import CaptainsPanel from './CaptainsPanel.jsx';
import LiveOperationsPanel from './LiveOperationsPanel.jsx';
import OverviewPanel from './OverviewPanel.jsx';
import PaymentsPanel from './PaymentsPanel.jsx';
import PricingPanel from './PricingPanel.jsx';
import SupportPanel from './SupportPanel.jsx';

const SECTIONS = [
  ['overview', 'Overview'],
  ['captains', 'Captains'],
  ['live', 'Live rides'],
  ['payments', 'Payments'],
  ['pricing', 'Pricing'],
  ['support', 'Support'],
];

export default function AdminPage() {
  const [section, setSection] = useState('overview');

  return (
    <div className="min-h-dvh bg-gray-50">
      <TopBar title="Admin operations" />
      <main className="mx-auto max-w-7xl p-4">
        <nav className="mb-5 flex gap-2 overflow-x-auto pb-2" aria-label="Admin dashboard sections">
          {SECTIONS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              aria-current={section === id ? 'page' : undefined}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${
                section === id ? 'border-ink bg-brand' : 'border-gray-300 bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {section === 'overview' && <OverviewPanel onNavigate={setSection} />}
        {section === 'captains' && <CaptainsPanel />}
        {section === 'live' && <LiveOperationsPanel />}
        {section === 'payments' && <PaymentsPanel />}
        {section === 'pricing' && <PricingPanel />}
        {section === 'support' && <SupportPanel />}
        <Disclaimer />
      </main>
    </div>
  );
}
