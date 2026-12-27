import { useState } from 'react';
import { Bot, CheckCircle2, Code2, FileText, ShieldCheck, Sparkles } from 'lucide-react';

const SAMPLE_CONVERSATIONS = [
  {
    id: 'qa',
    label: 'Software QA',
    user: 'How do I test a payment gateway?',
    assistant:
      'Start by testing successful payments, declined transactions, duplicate requests, payment timeouts, refunds, and transaction consistency.',
    codeSnippet: 'expect(tx.status).toBe("REFUNDED");',
  },
  {
    id: 'code',
    label: 'Programming',
    user: 'Explain binary search with Python.',
    assistant:
      'Binary search efficiently finds an element in sorted data by repeatedly dividing the search interval in half.',
    codeSnippet: 'mid = (left + right) // 2',
  },
];

export function AuthHeroPreview() {
  const [activeIdx, setActiveIdx] = useState(0);
  const active = SAMPLE_CONVERSATIONS[activeIdx];

  return (
    <div className="space-y-5">
      {/* Floating Capability Badges */}
      <div className="flex flex-wrap gap-2">
        {[
          { icon: Sparkles, label: 'AI Assistance' },
          { icon: FileText, label: 'Document Intelligence' },
          { icon: ShieldCheck, label: 'Software QA' },
          { icon: Code2, label: 'Engineering Workspace' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <span
              key={item.label}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-slate-100 backdrop-blur-md"
            >
              <Icon className="h-3.5 w-3.5 text-cyan-300" />
              {item.label}
            </span>
          );
        })}
      </div>

      {/* Interactive Chat Preview Card */}
      <div className="rounded-2xl border border-white/15 bg-slate-950/75 p-5 shadow-2xl backdrop-blur-xl animate-float-slow">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="text-xs font-semibold tracking-wide text-slate-200">
              PITECH-AI Workspace Preview
            </span>
          </div>
          <div className="flex gap-1.5">
            {SAMPLE_CONVERSATIONS.map((conv, idx) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  idx === activeIdx
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {conv.label}
              </button>
            ))}
          </div>
        </div>

        <div key={active.id} className="space-y-3.5 animate-message-in">
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-blue-600 px-3.5 py-2.5 text-xs text-white shadow-sm">
              {active.user}
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-sm">
              <Bot className="h-4 w-4" />
            </div>
            <div className="flex-1 rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-slate-200">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
                <span>PITECH AI</span>
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              </div>
              <p>{active.assistant}</p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200">
                <code>{active.codeSnippet}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
