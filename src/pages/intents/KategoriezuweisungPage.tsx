import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Kategorien, Personen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { useDashboardData } from '@/hooks/useDashboardData';
import { IntentWizardShell } from '@/components/IntentWizardShell';
import { EntitySelectStep } from '@/components/EntitySelectStep';
import { KategorienDialog } from '@/components/dialogs/KategorienDialog';
import { PersonenDialog } from '@/components/dialogs/PersonenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import {
  IconTag,
  IconUser,
  IconPlus,
  IconCheck,
  IconRefresh,
} from '@tabler/icons-react';

const WIZARD_STEPS = [
  { label: 'Kategorie wählen' },
  { label: 'Personen auswählen' },
  { label: 'Bestätigen & Speichern' },
];

function getInitials(person: Personen): string {
  const v = (person.fields.vorname ?? '').trim();
  const n = (person.fields.nachname ?? '').trim();
  if (v && n) return `${v[0]}${n[0]}`.toUpperCase();
  if (n) return n.slice(0, 2).toUpperCase();
  if (v) return v.slice(0, 2).toUpperCase();
  return '??';
}

function getPersonName(person: Personen): string {
  const v = person.fields.vorname ?? '';
  const n = person.fields.nachname ?? '';
  return [v, n].filter(Boolean).join(' ') || '(kein Name)';
}

function getKategorieUrls(person: Personen): string[] {
  const raw = person.fields.zugeordnete_kategorien;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as unknown as string[];
  if (typeof raw === 'string') return [raw];
  return [];
}

export default function KategoriezuweisungPage() {
  const [searchParams] = useSearchParams();
  const { kategorien, personen, loading, error, fetchAll } = useDashboardData();

  // Wizard state
  const [currentStep, setCurrentStep] = useState<number>(() => {
    const s = parseInt(searchParams.get('step') ?? '', 10);
    return s >= 1 && s <= 3 ? s : 1;
  });

  const [selectedKategorieId, setSelectedKategorieId] = useState<string | null>(() => {
    return searchParams.get('kategorieId') ?? null;
  });

  // Selected persons (record_ids)
  const [selectedPersonIds, setSelectedPersonIds] = useState<Set<string>>(new Set());

  // Dialog state
  const [kategorieDialogOpen, setKategorieDialogOpen] = useState(false);
  const [personDialogOpen, setPersonDialogOpen] = useState(false);

  // Save progress
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState(0);
  const [saveTotal, setSaveTotal] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // When kategorieId is pre-filled via URL, jump to step 2
  useEffect(() => {
    const kategorieId = searchParams.get('kategorieId');
    if (kategorieId && currentStep === 1) {
      setSelectedKategorieId(kategorieId);
      setCurrentStep(2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When kategorie is selected, pre-check persons already in that category
  const initSelectedPersons = useCallback((kategorieId: string, allPersonen: Personen[]) => {
    const preChecked = new Set<string>();
    for (const person of allPersonen) {
      const urls = getKategorieUrls(person);
      const ids = urls.map(u => extractRecordId(u)).filter(Boolean) as string[];
      if (ids.includes(kategorieId)) {
        preChecked.add(person.record_id);
      }
    }
    setSelectedPersonIds(preChecked);
  }, []);

  // Re-init selections when stepping to step 2 (category or data may have changed)
  useEffect(() => {
    if (currentStep === 2 && selectedKategorieId && personen.length > 0) {
      initSelectedPersons(selectedKategorieId, personen);
    }
  }, [currentStep, selectedKategorieId, personen, initSelectedPersons]);

  // Derived: persons originally in this category (before any changes in this session)
  const originalPersonIds = useMemo(() => {
    if (!selectedKategorieId) return new Set<string>();
    const set = new Set<string>();
    for (const p of personen) {
      const urls = getKategorieUrls(p);
      const ids = urls.map(u => extractRecordId(u)).filter(Boolean) as string[];
      if (ids.includes(selectedKategorieId)) set.add(p.record_id);
    }
    return set;
  }, [personen, selectedKategorieId]);

  // Derived: who will be added and who will be removed
  const toAdd = useMemo(() => {
    return personen.filter(p => selectedPersonIds.has(p.record_id) && !originalPersonIds.has(p.record_id));
  }, [personen, selectedPersonIds, originalPersonIds]);

  const toRemove = useMemo(() => {
    return personen.filter(p => !selectedPersonIds.has(p.record_id) && originalPersonIds.has(p.record_id));
  }, [personen, selectedPersonIds, originalPersonIds]);

  const selectedKategorie = useMemo(() => {
    if (!selectedKategorieId) return null;
    return kategorien.find(k => k.record_id === selectedKategorieId) ?? null;
  }, [kategorien, selectedKategorieId]);

  // Category selection handler
  function handleSelectKategorie(id: string) {
    setSelectedKategorieId(id);
    setCurrentStep(2);
  }

  // Person toggle handler
  function togglePerson(personId: string) {
    setSelectedPersonIds(prev => {
      const next = new Set(prev);
      if (next.has(personId)) {
        next.delete(personId);
      } else {
        next.add(personId);
      }
      return next;
    });
  }

  // Reset wizard
  function resetWizard() {
    setCurrentStep(1);
    setSelectedKategorieId(null);
    setSelectedPersonIds(new Set());
    setSaveSuccess(false);
    setSaveError(null);
    setSaveProgress(0);
    setSaveTotal(0);
  }

  // Save bulk assignments
  async function handleSave() {
    if (!selectedKategorieId) return;
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    const tasks: { person: Personen; action: 'add' | 'remove' }[] = [
      ...toAdd.map(p => ({ person: p, action: 'add' as const })),
      ...toRemove.map(p => ({ person: p, action: 'remove' as const })),
    ];

    setSaveTotal(tasks.length);
    setSaveProgress(0);

    let completed = 0;
    const errors: string[] = [];

    for (const { person, action } of tasks) {
      try {
        const currentUrls = getKategorieUrls(person);
        let newUrls: string[];

        if (action === 'add') {
          const newUrl = createRecordUrl(APP_IDS.KATEGORIEN, selectedKategorieId);
          // avoid duplicates
          if (!currentUrls.some(u => extractRecordId(u) === selectedKategorieId)) {
            newUrls = [...currentUrls, newUrl];
          } else {
            newUrls = currentUrls;
          }
        } else {
          newUrls = currentUrls.filter(u => extractRecordId(u) !== selectedKategorieId);
        }

        await LivingAppsService.updatePersonenEntry(person.record_id, {
          zugeordnete_kategorien: newUrls as unknown as string,
        });
      } catch {
        errors.push(getPersonName(person));
      }
      completed++;
      setSaveProgress(completed);
    }

    await fetchAll();
    setSaving(false);

    if (errors.length > 0) {
      setSaveError(`Fehler bei: ${errors.join(', ')}`);
    } else {
      setSaveSuccess(true);
    }
  }

  // Kategorie stats: how many persons are assigned
  const kategorieStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of personen) {
      const urls = getKategorieUrls(p);
      for (const url of urls) {
        const id = extractRecordId(url);
        if (id) map.set(id, (map.get(id) ?? 0) + 1);
      }
    }
    return map;
  }, [personen]);

  return (
    <IntentWizardShell
      title="Kategoriezuweisung"
      subtitle="Weise Personen in einem Schritt einer Kategorie zu oder entferne sie daraus."
      steps={WIZARD_STEPS}
      currentStep={currentStep}
      onStepChange={setCurrentStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* STEP 1: Kategorie wählen */}
      {currentStep === 1 && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Kategorie wählen</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Wähle eine Kategorie, um Personen zuzuweisen oder zu entfernen.
            </p>
          </div>

          <EntitySelectStep
            items={kategorien.map(k => ({
              id: k.record_id,
              title: k.fields.kategorie_name ?? '(kein Name)',
              subtitle: k.fields.kategorie_beschreibung,
              icon: <IconTag size={18} className="text-primary" />,
              stats: [
                {
                  label: 'Personen',
                  value: kategorieStats.get(k.record_id) ?? 0,
                },
              ],
            }))}
            onSelect={handleSelectKategorie}
            searchPlaceholder="Kategorie suchen..."
            emptyIcon={<IconTag size={32} />}
            emptyText="Keine Kategorien gefunden."
            createLabel="Neue Kategorie"
            onCreateNew={() => setKategorieDialogOpen(true)}
            createDialog={
              <KategorienDialog
                open={kategorieDialogOpen}
                onClose={() => setKategorieDialogOpen(false)}
                onSubmit={async (fields) => {
                  const result = await LivingAppsService.createKategorienEntry(fields);
                  await fetchAll();
                  // Auto-select the newly created category
                  if (result && typeof result === 'object') {
                    const entries = Object.entries(result as Record<string, unknown>);
                    if (entries.length > 0) {
                      const [newId] = entries[0];
                      setKategorieDialogOpen(false);
                      handleSelectKategorie(newId);
                    }
                  }
                }}
                enablePhotoScan={AI_PHOTO_SCAN['Kategorien']}
                enablePhotoLocation={AI_PHOTO_LOCATION['Kategorien']}
              />
            }
          />
        </div>
      )}

      {/* STEP 2: Personen auswählen */}
      {currentStep === 2 && selectedKategorie && (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-semibold">Personen auswählen</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Kategorie: <span className="font-medium text-foreground">{selectedKategorie.fields.kategorie_name ?? '(kein Name)'}</span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Badge variant="secondary" className="text-sm px-3 py-1">
                <IconUser size={14} className="mr-1.5" />
                {selectedPersonIds.size} {selectedPersonIds.size === 1 ? 'Person' : 'Personen'} ausgewählt
              </Badge>
            </div>
          </div>

          {/* Person list */}
          <div className="space-y-2">
            {personen.length === 0 && (
              <div className="text-center py-12 text-muted-foreground">
                <IconUser size={32} className="mx-auto mb-3 opacity-40" />
                <p className="text-sm">Keine Personen vorhanden.</p>
              </div>
            )}
            {personen.map(person => {
              const isSelected = selectedPersonIds.has(person.record_id);
              const name = getPersonName(person);
              const initials = getInitials(person);

              return (
                <button
                  key={person.record_id}
                  type="button"
                  onClick={() => togglePerson(person.record_id)}
                  className="w-full text-left flex items-center gap-3 p-4 rounded-xl border bg-card transition-colors overflow-hidden"
                  style={isSelected ? { borderColor: 'hsl(var(--primary))', backgroundColor: 'hsl(var(--primary) / 0.05)' } : {}}
                >
                  {/* Checkbox */}
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => togglePerson(person.record_id)}
                    className="shrink-0"
                    onClick={e => e.stopPropagation()}
                  />

                  {/* Avatar */}
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold shrink-0"
                    style={{
                      backgroundColor: isSelected ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--muted))',
                      color: isSelected ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                    }}
                  >
                    {initials}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm truncate">{name}</span>
                      {person.fields.aktiv !== undefined && (
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${
                            person.fields.aktiv
                              ? 'bg-green-100 text-green-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {person.fields.aktiv ? 'Aktiv' : 'Inaktiv'}
                        </span>
                      )}
                    </div>
                    {person.fields.email && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">{person.fields.email}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Add new person */}
          <div className="pt-2">
            <Button variant="outline" onClick={() => setPersonDialogOpen(true)} className="gap-1.5">
              <IconPlus size={15} />
              Neue Person
            </Button>
            <PersonenDialog
              open={personDialogOpen}
              onClose={() => setPersonDialogOpen(false)}
              onSubmit={async (fields) => {
                const result = await LivingAppsService.createPersonenEntry(fields);
                await fetchAll();
                // Auto-select the newly created person
                if (result && typeof result === 'object') {
                  const entries = Object.entries(result as Record<string, unknown>);
                  if (entries.length > 0) {
                    const [newId] = entries[0];
                    setSelectedPersonIds(prev => new Set([...prev, newId]));
                  }
                }
                setPersonDialogOpen(false);
              }}
              defaultValues={{
                zugeordnete_kategorien: createRecordUrl(APP_IDS.KATEGORIEN, selectedKategorie.record_id),
              }}
              kategorienList={kategorien}
              enablePhotoScan={AI_PHOTO_SCAN['Personen']}
              enablePhotoLocation={AI_PHOTO_LOCATION['Personen']}
            />
          </div>

          {/* Navigation */}
          <div className="flex items-center justify-between pt-4 border-t gap-3 flex-wrap">
            <Button variant="outline" onClick={() => setCurrentStep(1)}>
              Zurück
            </Button>
            <Button onClick={() => setCurrentStep(3)} disabled={selectedPersonIds.size === 0 && originalPersonIds.size === 0}>
              Weiter
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Bestätigen & Speichern */}
      {currentStep === 3 && selectedKategorie && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Bestätigen & Speichern</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Überprüfe die Änderungen und speichere die Zuweisungen.
            </p>
          </div>

          {/* Summary card */}
          <div className="rounded-xl border bg-card p-5 space-y-4 overflow-hidden">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-1">Kategorie</p>
              <p className="font-semibold text-foreground">{selectedKategorie.fields.kategorie_name ?? '(kein Name)'}</p>
              {selectedKategorie.fields.kategorie_beschreibung && (
                <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{selectedKategorie.fields.kategorie_beschreibung}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg bg-muted/50 p-3 text-center">
                <p className="text-2xl font-bold text-foreground">{selectedPersonIds.size}</p>
                <p className="text-xs text-muted-foreground mt-0.5">Personen gesamt</p>
              </div>
              <div className="rounded-lg bg-green-50 p-3 text-center">
                <p className="text-2xl font-bold text-green-700">{toAdd.length}</p>
                <p className="text-xs text-green-600 mt-0.5">werden hinzugefügt</p>
              </div>
              <div className="rounded-lg bg-red-50 p-3 text-center">
                <p className="text-2xl font-bold text-red-700">{toRemove.length}</p>
                <p className="text-xs text-red-600 mt-0.5">werden entfernt</p>
              </div>
            </div>

            {/* Detail lists */}
            {toAdd.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-2">Hinzufügen</p>
                <div className="space-y-1">
                  {toAdd.map(p => (
                    <div key={p.record_id} className="flex items-center gap-2 text-sm">
                      <IconPlus size={14} className="text-green-600 shrink-0" />
                      <span className="truncate">{getPersonName(p)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {toRemove.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-2">Entfernen</p>
                <div className="space-y-1">
                  {toRemove.map(p => (
                    <div key={p.record_id} className="flex items-center gap-2 text-sm">
                      <span className="text-red-500 font-bold text-base leading-none shrink-0">−</span>
                      <span className="truncate">{getPersonName(p)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {toAdd.length === 0 && toRemove.length === 0 && (
              <p className="text-sm text-muted-foreground">Keine Änderungen — die Zuweisungen bleiben unverändert.</p>
            )}
          </div>

          {/* Progress bar while saving */}
          {saving && saveTotal > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Speichere...</span>
                <span className="font-medium">{saveProgress} von {saveTotal} aktualisiert</span>
              </div>
              <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${saveTotal > 0 ? (saveProgress / saveTotal) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}

          {/* Error */}
          {saveError && (
            <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
              {saveError}
            </div>
          )}

          {/* Success state */}
          {saveSuccess && (
            <div className="rounded-xl border bg-green-50 border-green-200 p-5 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                <IconCheck size={22} className="text-green-600" stroke={2.5} />
              </div>
              <div>
                <p className="font-semibold text-green-800">Zuweisungen gespeichert!</p>
                <p className="text-sm text-green-600 mt-1">
                  {toAdd.length + toRemove.length === 0
                    ? 'Keine Änderungen vorgenommen.'
                    : `${toAdd.length} hinzugefügt, ${toRemove.length} entfernt.`}
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 flex-wrap">
                <Button variant="outline" onClick={resetWizard} className="gap-1.5">
                  <IconRefresh size={15} />
                  Neue Zuweisung starten
                </Button>
                <a href="#/" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline font-medium">
                  Zur Übersicht
                </a>
              </div>
            </div>
          )}

          {/* Navigation */}
          {!saveSuccess && (
            <div className="flex items-center justify-between pt-4 border-t gap-3 flex-wrap">
              <Button variant="outline" onClick={() => setCurrentStep(2)} disabled={saving}>
                Zurück
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving || (toAdd.length === 0 && toRemove.length === 0)}
                className="gap-1.5"
              >
                {saving ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Wird gespeichert...
                  </>
                ) : (
                  <>
                    <IconCheck size={15} stroke={2.5} />
                    Zuweisungen speichern
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </IntentWizardShell>
  );
}
