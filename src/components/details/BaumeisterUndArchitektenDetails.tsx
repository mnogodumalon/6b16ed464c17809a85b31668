import type { BaumeisterUndArchitekten, Denkmalobjekte } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface BaumeisterUndArchitektenDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: BaumeisterUndArchitekten;
  /** 1:N „Denkmalobjekte" (baumeister): VOLLE Liste — der Block filtert auf diesen Record. */
  denkmalobjekteList: Denkmalobjekte[];
  /** Zeilen-Klick → overlay.push auf das Denkmalobjekte-Detail (nie der Edit-Dialog). */
  onOpenDenkmalobjekte: (record: Denkmalobjekte) => void;
  /** Kontextuelles „+": öffnet den Denkmalobjekte-Dialog mit diesem Record vorgesetzt. */
  onAddDenkmalobjekte?: () => void;
  /** „Vorhandene wählen": Listenfeld-Rückbezug — hängt diesen Record an einen bestehenden Denkmalobjekte-Datensatz. */
  onPickDenkmalobjekte?: () => void;
}

export function BaumeisterUndArchitektenDetails({
  record,
  denkmalobjekteList,
  onOpenDenkmalobjekte,
  onAddDenkmalobjekte,
  onPickDenkmalobjekte,
}: BaumeisterUndArchitektenDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('baumeister_und_architekten', 'vorname')} value={record.fields.vorname} format="text" />
        <RecordField label={fieldLabel('baumeister_und_architekten', 'nachname')} value={record.fields.nachname} format="text" />
        <RecordField label={fieldLabel('baumeister_und_architekten', 'beruf')} value={record.fields.beruf} format="pill" />
        <RecordField label={fieldLabel('baumeister_und_architekten', 'lebensdaten')} value={record.fields.lebensdaten} format="text" />
        <RecordField label={fieldLabel('baumeister_und_architekten', 'bemerkung')} value={record.fields.bemerkung} format="longtext" className="md:col-span-2" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('denkmalobjekte')}
        items={denkmalobjekteList.filter(r => Array.isArray(r.fields.baumeister) && r.fields.baumeister.some((u: unknown) => extractRecordId(u) === record.record_id))}
        map={r => ({ name: displayNameOf('denkmalobjekte', r.fields as Record<string, unknown>) || appLabel('denkmalobjekte'), meta: displayPart(r.fields.zuletzt_geprueft) })}
        onOpen={onOpenDenkmalobjekte}
        onAdd={onAddDenkmalobjekte}
        onPick={onPickDenkmalobjekte}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.BAUMEISTER_UND_ARCHITEKTEN} recordId={record.record_id} readOnly={!perms.canWrite('baumeister_und_architekten')} />
    </>
  );
}
