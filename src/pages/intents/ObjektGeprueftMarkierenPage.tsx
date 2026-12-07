/**
 * Objekt als geprüft markieren — 3-Schritt-Wizard.
 * Steps: 1) Objekt wählen → 2) Angaben prüfen & Zustimmung setzen → 3) Prüfen & Prüfzeitpunkt speichern.
 * Reads: denkmalobjekte. Writes: denkmalobjekte (zuletzt_geprueft = jetzt, eigentuemer_zustimmung).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconAlertTriangle } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup, fieldDate } from '@/lib/journey';
import { useObjektGeprueftMarkierenFlow } from '@/lib/journey/flows/ObjektGeprueftMarkieren';
import { tx } from '@/i18n';

function lastChecked(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
  } catch {
    return iso;
  }
}

export default function ObjektGeprueftMarkierenPage() {
  const [step, setStep] = useState(1);
  const flow = useObjektGeprueftMarkierenFlow({
    steps: { denkmalobjekte: 1, eigentuemer_zustimmung: 2 },
    items: {
      denkmalobjekte: r => {
        const geprueft = lastChecked(fieldDate(r, 'zuletzt_geprueft'));
        return {
          id: r.id,
          title: fieldText(r, 'objektname'),
          subtitle: [fieldText(r, 'gemeinde'), fieldLookup(r, 'art')?.label].filter(Boolean).join(' · '),
          status: fieldLookup(r, 'eigentum') ?? undefined,
          stats: [{ label: tx('Zuletzt geprüft'), value: geprueft ?? '—' }],
        };
      },
    },
  });

  const pick = flow.pick('denkmalobjekte');
  const selectedId = pick.selectedId;
  const record = selectedId ? flow.picks.denkmalobjekte.recordOf(selectedId) : undefined;
  const eigentum = record ? fieldLookup(record, 'eigentum') : null;
  const isPrivat = eigentum?.key === 'privat';
  const geprueft = record ? lastChecked(fieldDate(record, 'zuletzt_geprueft')) : null;

  return (
    <IntentWizardShell
      title={tx('Objekt als geprüft markieren')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Bestätige die Prüfung eines Objekts mit aktuellem Datum und Uhrzeit.'),
        needs: [tx('Das Objekt, das du geprüft hast'), tx('Bei Privatbesitz: die Zustimmung des Eigentümers')],
      }}
    >
      <WizardStep label={tx('Objekt')} description={tx('Welches Objekt hast du geprüft?')}>
        <EntitySelectStep
          {...flow.picks.denkmalobjekte.select}
          {...pick}
          searchPlaceholder={tx('Name oder Gemeinde …')}
          avatar="none"
        />
      </WizardStep>

      <WizardStep
        label={tx('Angaben')}
        description={tx('Prüfe die Angaben und halte bei Privatbesitz die Zustimmung fest.')}
      >
        {record ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-1 overflow-hidden">
              <p className="font-semibold text-foreground truncate">{fieldText(record, 'objektname')}</p>
              <p className="text-sm text-muted-foreground">
                {[fieldText(record, 'gemeinde'), fieldLookup(record, 'art')?.label, eigentum?.label]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="text-sm text-muted-foreground">
                {geprueft ? tx`Zuletzt geprüft am ${geprueft}` : tx('Noch nie geprüft')}
              </p>
            </div>
            {isPrivat && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-800">
                <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
                <span>{tx('Dieses Objekt ist in Privatbesitz — halte fest, ob der Eigentümer der Veröffentlichung zugestimmt hat.')}</span>
              </div>
            )}
            <Bound form={flow.forms.denkmalobjekte} name="eigentuemer_zustimmung" />
            <StepNav
              onBack={() => setStep(1)}
              onNext={() => flow.validateStep(2)}
              nextStepLabel={tx('Prüfen')}
            />
          </div>
        ) : (
          <StepNav onBack={() => setStep(1)} nextDisabled>
            {tx('Dieser Schritt braucht die Auswahl aus Schritt 1.')}
          </StepNav>
        )}
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'zuletzt_geprueft', label: tx('Prüfzeitpunkt'), value: tx('Jetzt (Datum und Uhrzeit beim Speichern)') }]}
            whatHappensNext={tx('Das Objekt erhält den aktuellen Prüfzeitpunkt.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          next={[
            { label: tx('Weiteres Objekt prüfen'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Denkmalobjekt erfassen'), href: '#/intents/denkmalobjekt-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
