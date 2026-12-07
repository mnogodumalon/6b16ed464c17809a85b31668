/**
 * Denkmalobjekt erfassen — 5-Schritt-Wizard + Prüfen.
 * Steps: 1) Name, Art, Epoche, Gemeinde, Standort → 2) Position, Foto, Wikipedia → 3) Baumeister wählen
 *        → 4) Eigentumsverhältnis (+ Zustimmung bei Privatbesitz) → 5) Hauptobjekt bei Doppelerfassung → 6) Prüfen & anlegen.
 * Reads: baumeister_und_architekten, denkmalobjekte. Writes: denkmalobjekte (via useDenkmalobjektErfassenFlow).
 * Composes: IntentWizardShell, Bound, Field, EntitySelectStep, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup } from '@/lib/journey';
import { useDenkmalobjektErfassenFlow } from '@/lib/journey/flows/DenkmalobjektErfassen';
import { tx } from '@/i18n';

export default function DenkmalobjektErfassenPage() {
  const [step, setStep] = useState(1);
  const flow = useDenkmalobjektErfassenFlow({
    steps: {
      objektname: 1, art: 1, stilepoche: 1, gemeinde: 1, standort: 1,
      position: 2, foto: 2, wikipedia_link: 2,
      baumeister: 3,
      eigentum: 4, eigentuemer_zustimmung: 4,
      hauptobjekt: 5,
    },
    items: {
      baumeister: r => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
        subtitle: [fieldLookup(r, 'beruf')?.label, fieldText(r, 'lebensdaten')].filter(Boolean).join(' · '),
      }),
      hauptobjekt: r => ({
        id: r.id,
        title: fieldText(r, 'objektname'),
        subtitle: [fieldLookup(r, 'art')?.label, fieldText(r, 'gemeinde')].filter(Boolean).join(' · '),
      }),
    },
  });
  const form = flow.forms.denkmalobjekte;
  const eigentum = form.get('eigentum');
  const eigentumKey = typeof eigentum === 'object' && eigentum !== null ? (eigentum as { key?: string }).key : eigentum;
  const isPrivat = eigentumKey === 'privat';

  return (
    <IntentWizardShell
      title={tx('Denkmalobjekt erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Lege ein neues Denkmalobjekt mit Standort, Foto und Beteiligten an.'),
        needs: [tx('Name und Gemeinde'), tx('Position auf der Karte'), tx('Eigentumsverhältnis')],
      }}
    >
      <WizardStep label={tx('Grunddaten')} description={tx('Wie heißt das Objekt, was ist es und wo steht es?')}>
        <div className="space-y-4">
          <Bound form={form} name="objektname" />
          <Bound form={form} name="art" />
          <Bound form={form} name="stilepoche" />
          <Bound form={form} name="gemeinde" />
          <Bound form={form} name="standort" />
          <StepNav hideBack onNext={() => flow.validateStep(1)} nextStepLabel={tx('Position & Foto')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Position & Foto')} description={tx('Setze das Objekt auf die Karte und füge ein Foto hinzu.')}>
        <div className="space-y-4">
          <Bound form={form} name="position" />
          <Bound form={form} name="foto" />
          <Bound form={form} name="wikipedia_link" />
          <StepNav onBack={() => setStep(1)} onNext={() => flow.validateStep(2)} nextStepLabel={tx('Baumeister')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Baumeister')} description={tx('Wähle die beteiligten Baumeister und Architekten aus.')}>
        <div className="space-y-4">
          <Field form={form} name="baumeister">
            <EntitySelectStep
              {...flow.picks.baumeister.select}
              {...flow.pickMany('baumeister')}
              avatar="initials"
              searchPlaceholder={tx('Name suchen …')}
            />
          </Field>
          <StepNav onBack={() => setStep(2)} onNext={() => flow.validateStep(3)} nextStepLabel={tx('Eigentum')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Eigentum')} description={tx('Wem gehört das Objekt? Bei Privatbesitz brauchen wir die Zustimmung.')}>
        <div className="space-y-4">
          <Bound form={form} name="eigentum" />
          {isPrivat && (
            <Bound
              form={form}
              name="eigentuemer_zustimmung"
              hint={tx('Bei Privatbesitz muss der Eigentümer der Veröffentlichung zustimmen.')}
            />
          )}
          <StepNav onBack={() => setStep(3)} onNext={() => flow.validateStep(4)} nextStepLabel={tx('Doppelerfassung')} />
        </div>
      </WizardStep>

      <WizardStep
        label={tx('Doppelerfassung')}
        description={tx('Ist das Objekt schon unter anderem Namen erfasst? Dann wähle das Hauptobjekt — sonst einfach weiter.')}
      >
        <div className="space-y-4">
          <EntitySelectStep
            {...flow.picks.hauptobjekt.select}
            {...flow.pick('hauptobjekt')}
            searchPlaceholder={tx('Objektname suchen …')}
            avatar="none"
          />
          <StepNav onBack={() => setStep(4)} onNext={() => flow.validateStep(5)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Das Denkmalobjekt wird angelegt und mit dem heutigen Prüfdatum versehen.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Objekt als geprüft markieren'), href: '#/intents/objekt-geprueft-markieren' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
