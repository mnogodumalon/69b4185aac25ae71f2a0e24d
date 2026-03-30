import { useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Kategorien, Personen } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { useDashboardData } from '@/hooks/useDashboardData';
import { IntentWizardShell } from '@/components/IntentWizardShell';
import { EntitySelectStep } from '@/components/EntitySelectStep';
import { PersonenDialog } from '@/components/dialogs/PersonenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { formatDate } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  IconCalendar,
  IconCheck,
  IconUsers,
  IconAlertTriangle,
  IconClockExclamation,
  IconRefresh,
  IconArrowRight,
  IconArrowLeft,
} from '@tabler/icons-react';

const WIZARD_STEPS = [
  { label: 'Gruppe wählen' },
  { label: 'Personen auswählen' },
  { label: 'Termin festlegen' },
];

const ALL_PERSONS_ID = '__all__';

export default function TerminplanungPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { kategorien, personen, loading, error, fetchAll } = useDashboardData();

  // Step state — read from URL on mount
  const initialStep = useMemo(() => {
    const s = parseInt(searchParams.get('step') ?? '1', 10);
    return s >= 1 && s <= 3 ? s : 1;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [currentStep, setCurrentStep] = useState(initialStep);
  const [selectedKategorieId, setSelectedKategorieId] = useState<string | null>(
    searchParams.get('kategorieId') ?? null
  );
  const [selectedPersonIds, setSelectedPersonIds] = useState<Set<string>>(new Set());
  const [selectedDatetime, setSelectedDatetime] = useState<string>('');
  const [personenDialogOpen, setPersonenDialogOpen] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ done: number; total: number } | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [savedDatetime, setSavedDatetime] = useState<string>('');

  const now = useMemo(() => new Date(), []);

  const isOverdue = useCallback(
    (termin: string) => new Date(termin) < now,
    [now]
  );

  const hasNoAppointment = (p: Personen) => !p.fields.termin;
  const hasOverdueAppointment = (p: Personen) =>
    !!p.fields.termin && isOverdue(p.fields.termin);

  // Filter persons by selected category
  const filteredPersonen = useMemo(() => {
    if (!selectedKategorieId || selectedKategorieId === ALL_PERSONS_ID) {
      return personen;
    }
    return personen.filter((p) => {
      const cats = p.fields.zugeordnete_kategorien as unknown as string[] | undefined;
      return cats?.some((url) => url.includes(selectedKategorieId));
    });
  }, [personen, selectedKategorieId]);

  // Pre-select persons with no appointment or overdue appointment when category changes
  useEffect(() => {
    if (currentStep === 2) {
      const toSelect = new Set<string>();
      filteredPersonen.forEach((p) => {
        if (hasNoAppointment(p) || hasOverdueAppointment(p)) {
          toSelect.add(p.record_id);
        }
      });
      setSelectedPersonIds(toSelect);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKategorieId, currentStep, filteredPersonen]);

  // Sync URL params when step changes
  useEffect(() => {
    const params = new URLSearchParams(searchParams);
    if (currentStep > 1) {
      params.set('step', String(currentStep));
    } else {
      params.delete('step');
    }
    if (selectedKategorieId && selectedKategorieId !== ALL_PERSONS_ID) {
      params.set('kategorieId', selectedKategorieId);
    } else if (selectedKategorieId === ALL_PERSONS_ID) {
      params.delete('kategorieId');
    }
    setSearchParams(params, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedKategorieId]);

  // Handle deep-link: if kategorieId in URL, jump to step 2
  useEffect(() => {
    const urlKategorieId = searchParams.get('kategorieId');
    if (urlKategorieId && initialStep === 1) {
      setSelectedKategorieId(urlKategorieId);
      setCurrentStep(2);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stats per category
  const categoryStats = useMemo(() => {
    const stats: Record<string, { noAppointment: number; overdue: number; total: number }> = {};

    // All persons stats
    stats[ALL_PERSONS_ID] = { noAppointment: 0, overdue: 0, total: personen.length };
    personen.forEach((p) => {
      if (hasNoAppointment(p)) stats[ALL_PERSONS_ID].noAppointment++;
      if (hasOverdueAppointment(p)) stats[ALL_PERSONS_ID].overdue++;
    });

    kategorien.forEach((k) => {
      const inCat = personen.filter((p) => {
        const cats = p.fields.zugeordnete_kategorien as unknown as string[] | undefined;
        return cats?.some((url) => url.includes(k.record_id));
      });
      stats[k.record_id] = { noAppointment: 0, overdue: 0, total: inCat.length };
      inCat.forEach((p) => {
        if (hasNoAppointment(p)) stats[k.record_id].noAppointment++;
        if (hasOverdueAppointment(p)) stats[k.record_id].overdue++;
      });
    });

    return stats;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personen, kategorien]);

  const handleKategorieSelect = (id: string) => {
    setSelectedKategorieId(id);
    setCurrentStep(2);
  };

  const handleTogglePerson = (id: string) => {
    setSelectedPersonIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedPersonIds(new Set(filteredPersonen.map((p) => p.record_id)));
  };

  const handleDeselectAll = () => {
    setSelectedPersonIds(new Set());
  };

  const handleSave = async () => {
    const toUpdate = filteredPersonen.filter((p) => selectedPersonIds.has(p.record_id));
    const datetime = selectedDatetime.slice(0, 16);
    setSaveProgress({ done: 0, total: toUpdate.length });
    setSaveSuccess(false);

    for (let i = 0; i < toUpdate.length; i++) {
      await LivingAppsService.updatePersonenEntry(toUpdate[i].record_id, {
        termin: datetime,
      });
      setSaveProgress({ done: i + 1, total: toUpdate.length });
    }

    setSavedDatetime(datetime);
    setSaveSuccess(true);
    setSaveProgress(null);
    await fetchAll();
  };

  const handleReset = () => {
    setCurrentStep(1);
    setSelectedKategorieId(null);
    setSelectedPersonIds(new Set());
    setSelectedDatetime('');
    setSaveSuccess(false);
    setSaveProgress(null);
    setSavedDatetime('');
    const params = new URLSearchParams();
    setSearchParams(params, { replace: true });
  };

  // Counters for step 2
  const selectedPersonsList = useMemo(
    () => filteredPersonen.filter((p) => selectedPersonIds.has(p.record_id)),
    [filteredPersonen, selectedPersonIds]
  );

  const noAppointmentCount = useMemo(
    () => selectedPersonsList.filter((p) => hasNoAppointment(p)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedPersonsList]
  );

  const overdueCount = useMemo(
    () => selectedPersonsList.filter((p) => hasOverdueAppointment(p)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedPersonsList]
  );

  // Category select items for step 1
  const kategoriSelectItems = useMemo(() => {
    const allStats = categoryStats[ALL_PERSONS_ID] ?? { noAppointment: 0, overdue: 0, total: 0 };
    const allItem = {
      id: ALL_PERSONS_ID,
      title: 'Alle Personen',
      subtitle: `${allStats.total} Person${allStats.total !== 1 ? 'en' : ''} insgesamt`,
      stats: [
        { label: 'Ohne Termin', value: allStats.noAppointment },
        { label: 'Überfällig', value: allStats.overdue },
      ],
    };

    const catItems = kategorien.map((k) => {
      const s = categoryStats[k.record_id] ?? { noAppointment: 0, overdue: 0, total: 0 };
      return {
        id: k.record_id,
        title: k.fields.kategorie_name ?? '(Unbekannte Kategorie)',
        subtitle: `${s.total} Person${s.total !== 1 ? 'en' : ''}`,
        stats: [
          { label: 'Ohne Termin', value: s.noAppointment },
          { label: 'Überfällig', value: s.overdue },
        ],
      };
    });

    return [allItem, ...catItems];
  }, [kategorien, categoryStats]);

  const selectedKategorieName = useMemo(() => {
    if (!selectedKategorieId || selectedKategorieId === ALL_PERSONS_ID) return 'Alle Personen';
    const k = kategorien.find((k) => k.record_id === selectedKategorieId);
    return k?.fields.kategorie_name ?? 'Unbekannte Gruppe';
  }, [selectedKategorieId, kategorien]);

  const getInitials = (p: Personen) => {
    const v = p.fields.vorname?.charAt(0) ?? '';
    const n = p.fields.nachname?.charAt(0) ?? '';
    return (v + n).toUpperCase() || '?';
  };

  const getFullName = (p: Personen) => {
    const parts = [p.fields.vorname, p.fields.nachname].filter(Boolean);
    return parts.length > 0 ? parts.join(' ') : '(Unbekannte Person)';
  };

  // Min datetime for input: now
  const minDatetime = useMemo(() => {
    const d = new Date();
    d.setSeconds(0, 0);
    return d.toISOString().slice(0, 16);
  }, []);

  return (
    <IntentWizardShell
      title="Terminplanung"
      subtitle="Weise mehreren Personen in einem Schritt neue Termine zu."
      steps={WIZARD_STEPS}
      currentStep={currentStep}
      onStepChange={setCurrentStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Gruppe wählen */}
      {currentStep === 1 && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Wähle eine Gruppe aus, um die Personen zu filtern, oder wähle "Alle Personen".
          </p>
          <EntitySelectStep
            items={kategoriSelectItems}
            onSelect={handleKategorieSelect}
            searchPlaceholder="Gruppe suchen..."
            emptyIcon={<IconUsers size={32} />}
            emptyText="Keine Gruppen gefunden."
          />
        </div>
      )}

      {/* Step 2: Personen auswählen */}
      {currentStep === 2 && (
        <div className="space-y-4">
          {/* Header with group info and back button */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCurrentStep(1)}
              className="gap-1 shrink-0"
            >
              <IconArrowLeft size={15} stroke={2} />
              Zurück
            </Button>
            <span className="text-sm text-muted-foreground truncate">
              Gruppe: <span className="font-medium text-foreground">{selectedKategorieName}</span>
            </span>
          </div>

          {/* Live counter */}
          <div className="rounded-xl border bg-muted/40 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-semibold text-foreground">
                {selectedPersonIds.size} Person{selectedPersonIds.size !== 1 ? 'en' : ''} ausgewählt
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={handleSelectAll}>
                  Alle
                </Button>
                <Button variant="outline" size="sm" onClick={handleDeselectAll}>
                  Keine
                </Button>
              </div>
            </div>
            {selectedPersonIds.size > 0 && (
              <p className="text-xs text-muted-foreground">
                davon ohne Termin:{' '}
                <span className="font-medium text-amber-600">{noAppointmentCount}</span>
                {', '}
                überfällig:{' '}
                <span className="font-medium text-red-600">{overdueCount}</span>
              </p>
            )}
          </div>

          {/* Person cards */}
          {filteredPersonen.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <IconUsers size={32} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">Keine Personen in dieser Gruppe.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredPersonen.map((p) => {
                const selected = selectedPersonIds.has(p.record_id);
                const noAppt = hasNoAppointment(p);
                const overdue = hasOverdueAppointment(p);
                return (
                  <button
                    key={p.record_id}
                    type="button"
                    onClick={() => handleTogglePerson(p.record_id)}
                    className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border transition-colors overflow-hidden ${
                      selected
                        ? 'border-primary/50 bg-primary/5'
                        : 'bg-card hover:bg-accent'
                    }`}
                  >
                    {/* Checkbox indicator */}
                    <div
                      className={`w-5 h-5 rounded-md border-2 shrink-0 flex items-center justify-center transition-colors ${
                        selected
                          ? 'bg-primary border-primary'
                          : 'border-muted-foreground/40'
                      }`}
                    >
                      {selected && <IconCheck size={12} stroke={3} className="text-primary-foreground" />}
                    </div>

                    {/* Avatar */}
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        selected ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {getInitials(p)}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium truncate">{getFullName(p)}</span>
                        {p.fields.aktiv === true && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 shrink-0">
                            Aktiv
                          </span>
                        )}
                        {p.fields.aktiv === false && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 shrink-0">
                            Inaktiv
                          </span>
                        )}
                      </div>
                      {noAppt ? (
                        <span className="text-xs text-amber-600 font-medium flex items-center gap-1 mt-0.5">
                          <IconAlertTriangle size={11} stroke={2} />
                          Kein Termin
                        </span>
                      ) : overdue ? (
                        <span className="text-xs text-red-600 font-medium flex items-center gap-1 mt-0.5">
                          <IconClockExclamation size={11} stroke={2} />
                          Überfällig: {formatDate(p.fields.termin)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground mt-0.5">
                          Termin: {formatDate(p.fields.termin)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* "Neue Person" button + dialog */}
          <div className="pt-2">
            <Button
              variant="outline"
              className="w-full gap-2"
              onClick={() => setPersonenDialogOpen(true)}
            >
              <IconUsers size={16} stroke={2} />
              Neue Person anlegen
            </Button>
            <PersonenDialog
              open={personenDialogOpen}
              onClose={() => setPersonenDialogOpen(false)}
              onSubmit={async (fields: Record<string, unknown>) => {
                await LivingAppsService.createPersonenEntry(fields as Parameters<typeof LivingAppsService.createPersonenEntry>[0]);
                await fetchAll();
              }}
              kategorienList={kategorien as Kategorien[]}
              enablePhotoScan={AI_PHOTO_SCAN['Personen']}
              enablePhotoLocation={AI_PHOTO_LOCATION['Personen']}
            />
          </div>

          {/* Next button */}
          <div className="flex justify-end pt-2">
            <Button
              disabled={selectedPersonIds.size === 0}
              onClick={() => setCurrentStep(3)}
              className="gap-2"
            >
              Weiter
              <IconArrowRight size={16} stroke={2} />
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Termin festlegen & Speichern */}
      {currentStep === 3 && (
        <div className="space-y-5">
          {saveSuccess ? (
            /* Success state */
            <div className="rounded-2xl border bg-green-50 border-green-200 p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                <IconCheck size={28} stroke={2.5} className="text-green-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-green-800">Termine gesetzt!</h3>
                <p className="text-sm text-green-700 mt-1">
                  {selectedPersonIds.size} Termin{selectedPersonIds.size !== 1 ? 'e' : ''} gesetzt für{' '}
                  <span className="font-medium">{formatDate(savedDatetime)}</span>
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                <Button onClick={handleReset} variant="outline" className="gap-2">
                  <IconRefresh size={16} stroke={2} />
                  Neue Planung starten
                </Button>
                <Button asChild variant="secondary">
                  <a href="#/personen">Zur Übersicht</a>
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Back button */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCurrentStep(2)}
                className="gap-1"
              >
                <IconArrowLeft size={15} stroke={2} />
                Zurück
              </Button>

              {/* Datetime picker */}
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <IconCalendar size={16} stroke={2} className="text-muted-foreground" />
                  Neuer Termin
                </label>
                <Input
                  type="datetime-local"
                  value={selectedDatetime}
                  min={minDatetime}
                  onChange={(e) => setSelectedDatetime(e.target.value)}
                  className="max-w-xs"
                />
              </div>

              {/* List of selected persons */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  Ausgewählte Personen ({selectedPersonIds.size})
                </p>
                <div className="rounded-xl border overflow-hidden">
                  <div className="max-h-56 overflow-y-auto divide-y">
                    {filteredPersonen
                      .filter((p) => selectedPersonIds.has(p.record_id))
                      .map((p) => (
                        <div
                          key={p.record_id}
                          className="flex items-center gap-3 px-3 py-2.5 text-sm bg-card"
                        >
                          <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-bold shrink-0 text-muted-foreground">
                            {getInitials(p)}
                          </div>
                          <span className="truncate min-w-0">{getFullName(p)}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>

              {/* Progress bar during save */}
              {saveProgress !== null && (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Wird gespeichert…</span>
                    <span>
                      {saveProgress.done} von {saveProgress.total} aktualisiert
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className="h-2 bg-primary rounded-full transition-all duration-300"
                      style={{
                        width: `${
                          saveProgress.total > 0
                            ? Math.round((saveProgress.done / saveProgress.total) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Save button */}
              <div className="flex justify-end pt-2">
                <Button
                  disabled={!selectedDatetime || selectedPersonIds.size === 0 || saveProgress !== null}
                  onClick={handleSave}
                  className="gap-2"
                >
                  {saveProgress !== null ? (
                    <>
                      <IconRefresh size={16} stroke={2} className="animate-spin" />
                      Speichern…
                    </>
                  ) : (
                    <>
                      <IconCalendar size={16} stroke={2} />
                      Termine speichern
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </IntentWizardShell>
  );
}
