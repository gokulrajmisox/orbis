import { useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '../../lib/format'
import { usePrefs, type MotionPref } from '../../state/prefs'
import { toast, useReview } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { Segmented, Select } from '../../components/ui/Menus'
import { Modal } from '../../components/ui/Overlay'
import { GlassSurface } from '../../components/ui/GlassSurface'
import { PageHeader } from '../components/PageHeader'

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-6 border-b border-line py-7 first:pt-2 last:border-b-0 lg:grid-cols-12">
      <div className="lg:col-span-4">
        <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-3">{description}</p>
      </div>
      <div className="space-y-4 lg:col-span-8">{children}</div>
    </section>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <GlassSurface variant="primary" className="flex items-center justify-between gap-4 px-4 py-3.5">
      <div className="min-w-0">
        <p className="text-[13.5px] font-medium text-ink">{label}</p>
        <p className="mt-0.5 text-[12px] text-ink-3">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-ring',
          checked ? 'border-accent bg-accent' : 'border-line-2 bg-paper-2',
        )}
      >
        <span
          className={cn(
            'inline-block size-4 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
    </GlassSurface>
  )
}

export default function Settings() {
  const prefs = usePrefs()
  const resetReviews = useReview((s) => s.resetReviews)
  const [confirmReset, setConfirmReset] = useState(false)

  return (
    <div className="mx-auto max-w-[980px] space-y-4">
      <PageHeader
        index="07"
        section="Settings"
        title="Workspace"
        accent="preferences."
        subtitle="Configure local matching tolerances, motion preferences, and notification rules."
      />
      <Section
        title="Reconciliation tolerances"
        description="Local UI preferences for matching thresholds. Changes are saved to your browser only."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="rounded-[9px] border border-line bg-surface p-4">
            <span className="eyebrow text-ink-3">Amount tolerance (INR)</span>
            <input
              type="number"
              min={0}
              max={50000}
              value={prefs.amountTolerance}
              onChange={(e) => prefs.set({ amountTolerance: Number(e.target.value) || 0 })}
              className="tnum mt-2 w-full rounded-[6px] border border-line-2 bg-paper px-3 py-1.5 font-mono text-[14px] text-ink outline-none focus:border-accent"
            />
          </label>
          <label className="rounded-[9px] border border-line bg-surface p-4">
            <span className="eyebrow text-ink-3">Date window (days)</span>
            <input
              type="number"
              min={0}
              max={45}
              value={prefs.dateWindow}
              onChange={(e) => prefs.set({ dateWindow: Number(e.target.value) || 0 })}
              className="tnum mt-2 w-full rounded-[6px] border border-line-2 bg-paper px-3 py-1.5 font-mono text-[14px] text-ink outline-none focus:border-accent"
            />
          </label>
        </div>

        <ToggleRow
          label="Hold suspected duplicates"
          hint="Automatically flag re-submitted invoice numbers for review before payment."
          checked={prefs.holdDuplicates}
          onChange={(v) => prefs.set({ holdDuplicates: v })}
        />
        <ToggleRow
          label="Require invoice reference in bank descriptor"
          hint="Restrict exact matches to wire/ACH lines carrying an invoice number."
          checked={prefs.requireReference}
          onChange={(v) => prefs.set({ requireReference: v })}
        />
      </Section>

      <Section title="Interface & motion" description="Adjust visual choreography, reduced-motion overrides, and regional formatting.">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[9px] border border-line bg-surface px-4 py-3.5">
          <div>
            <p className="text-[13.5px] font-medium text-ink">Motion preference</p>
            <p className="mt-0.5 text-[12px] text-ink-3">Applies to both the 3D landing experience and dashboard transitions.</p>
          </div>
          <Segmented<MotionPref>
            label="Motion preference"
            value={prefs.motion}
            onChange={(m) => prefs.set({ motion: m })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'full', label: 'Full' },
              { value: 'reduced', label: 'Reduced' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[9px] border border-line bg-surface px-4 py-3.5">
          <div>
            <p className="text-[13.5px] font-medium text-ink">Date format</p>
            <p className="mt-0.5 text-[12px] text-ink-3">Display preference for ledger tables and exports.</p>
          </div>
          <Select
            label="Format"
            align="right"
            value={prefs.dateFormat}
            onChange={(dateFormat) => prefs.set({ dateFormat })}
            className="w-[200px]"
            options={[
              { value: 'MMM D, YYYY', label: 'Dec 16, 2026' },
              { value: 'YYYY-MM-DD', label: '2026-12-16' },
              { value: 'DD/MM/YYYY', label: '16/12/2026' },
            ]}
          />
        </div>
      </Section>

      <Section title="Notifications" description="Choose which local workspace alerts appear in the top bar.">
        <ToggleRow
          label="High-severity exceptions"
          hint="Surface an indicator when an exception exceeds ₹2,50,000 or 45 days overdue."
          checked={prefs.notifyHighSeverity}
          onChange={(v) => prefs.set({ notifyHighSeverity: v })}
        />
        <ToggleRow
          label="Run completion"
          hint="Notify when a simulated reconciliation cycle finishes."
          checked={prefs.notifyRunComplete}
          onChange={(v) => prefs.set({ notifyRunComplete: v })}
        />
        <ToggleRow
          label="Weekly close digest"
          hint="Include weekly volume summaries in the notification tray."
          checked={prefs.weeklyDigest}
          onChange={(v) => prefs.set({ weeklyDigest: v })}
        />
      </Section>

      <Section title="Demo workspace" description="Clear locally persisted exception reviews, notes, and settings.">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw />}
            onClick={() => {
              resetReviews()
              toast({ title: 'Exception review state cleared', tone: 'ok' })
            }}
          >
            Reset exception reviews
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
            Reset all settings
          </Button>
        </div>
      </Section>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset workspace preferences?"
        footer={
          <>
            <Button size="sm" variant="secondary" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                prefs.reset()
                resetReviews()
                setConfirmReset(false)
                toast({ title: 'Workspace reset to defaults', tone: 'ok' })
              }}
            >
              Reset everything
            </Button>
          </>
        }
      >
        This restores default reconciliation tolerances, motion preferences, and clears any local exception review notes.
      </Modal>
    </div>
  )
}
