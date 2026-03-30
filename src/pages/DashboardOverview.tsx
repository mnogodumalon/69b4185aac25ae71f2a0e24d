import { useState, useMemo } from 'react';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichPersonen } from '@/lib/enrich';
import type { EnrichedPersonen } from '@/types/enriched';
import type { Kategorien } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { PersonenDialog } from '@/components/dialogs/PersonenDialog';
import { KategorienDialog } from '@/components/dialogs/KategorienDialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatCard } from '@/components/StatCard';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import {
  IconAlertCircle, IconPlus, IconPencil, IconTrash, IconSearch,
  IconMail, IconPhone, IconWorld, IconMapPin, IconCalendar,
  IconUser, IconTag, IconUsers, IconFileText,
  IconRocket, IconChevronRight, IconTagsOff,
} from '@tabler/icons-react';

function getCategoryIds(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return (val as string[]).map(url => {
      const m = String(url).match(/([a-f0-9]{24})$/i);
      return m ? m[1] : '';
    }).filter(Boolean);
  }
  const m = String(val).match(/([a-f0-9]{24})$/i);
  return m ? [m[1]] : [];
}

export default function DashboardOverview() {
  const {
    kategorien, personen, kategorienMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [personDialogOpen, setPersonDialogOpen] = useState(false);
  const [editPerson, setEditPerson] = useState<EnrichedPersonen | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedPersonen | null>(null);
  const [kategorienDialogOpen, setKategorienDialogOpen] = useState(false);

  const enrichedPersonen = useMemo(
    () => enrichPersonen(personen, { kategorienMap }),
    [personen, kategorienMap]
  );

  const selectedPerson = useMemo(
    () => enrichedPersonen.find(p => p.record_id === selectedPersonId) ?? null,
    [enrichedPersonen, selectedPersonId]
  );

  const stats = useMemo(() => {
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    return {
      total: personen.length,
      active: personen.filter(p => p.fields.aktiv === true).length,
      upcoming: personen.filter(p => {
        if (!p.fields.termin) return false;
        const d = new Date(p.fields.termin);
        return d >= now && d <= weekLater;
      }).length,
      categories: kategorien.length,
    };
  }, [personen, kategorien]);

  const filteredPersonen = useMemo(() => {
    let list = enrichedPersonen;
    if (categoryFilter !== 'all') {
      list = list.filter(p => {
        const ids = getCategoryIds(p.fields.zugeordnete_kategorien as unknown);
        return ids.includes(categoryFilter);
      });
    }
    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter(p =>
        `${p.fields.vorname ?? ''} ${p.fields.nachname ?? ''}`.toLowerCase().includes(s) ||
        (p.fields.email ?? '').toLowerCase().includes(s) ||
        (p.fields.stadt ?? '').toLowerCase().includes(s)
      );
    }
    return list;
  }, [enrichedPersonen, search, categoryFilter]);

  async function handleDeletePerson() {
    if (!deleteTarget) return;
    await LivingAppsService.deletePersonenEntry(deleteTarget.record_id);
    if (selectedPersonId === deleteTarget.record_id) setSelectedPersonId(null);
    setDeleteTarget(null);
    fetchAll();
  }

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  return (
    <div className="space-y-6">
      {/* Workflows */}
      <div>
        <h2 className="font-semibold flex items-center gap-2 mb-3">
          <IconRocket size={16} className="shrink-0 text-muted-foreground" />
          Workflows
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="#/intents/kategoriezuweisung"
            className="bg-card border border-border border-l-4 border-l-primary rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center justify-between gap-3 group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <IconTagsOff size={18} className="text-primary" stroke={1.5} />
              </div>
              <div className="min-w-0">
                <p className="font-medium text-sm truncate">Kategoriezuweisung</p>
                <p className="text-xs text-muted-foreground truncate">Personen einer Kategorie zuweisen</p>
              </div>
            </div>
            <IconChevronRight size={16} className="shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
          </a>
          <a
            href="#/intents/terminplanung"
            className="bg-card border border-border border-l-4 border-l-primary rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center justify-between gap-3 group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <IconCalendar size={18} className="text-primary" stroke={1.5} />
              </div>
              <div className="min-w-0">
                <p className="font-medium text-sm truncate">Terminplanung</p>
                <p className="text-xs text-muted-foreground truncate">Termine für mehrere Personen setzen</p>
              </div>
            </div>
            <IconChevronRight size={16} className="shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
          </a>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Personen"
          value={String(stats.total)}
          description="Gesamt"
          icon={<IconUsers size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Aktiv"
          value={String(stats.active)}
          description="Aktive Personen"
          icon={<IconUser size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Termine"
          value={String(stats.upcoming)}
          description="Nächste 7 Tage"
          icon={<IconCalendar size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Kategorien"
          value={String(stats.categories)}
          description="Gesamt"
          icon={<IconTag size={18} className="text-muted-foreground" />}
        />
      </div>

      {/* Main: list + detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Left: person list */}
        <div className="lg:col-span-1 bg-card rounded-2xl border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between gap-2">
            <h2 className="font-semibold text-sm text-foreground min-w-0 truncate">
              Personen
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">({filteredPersonen.length})</span>
            </h2>
            <Button
              size="sm"
              className="h-8 shrink-0"
              onClick={() => { setEditPerson(null); setPersonDialogOpen(true); }}
            >
              <IconPlus size={14} className="mr-1 shrink-0" />
              Neu
            </Button>
          </div>

          <div className="p-3 space-y-2 border-b border-border">
            <div className="relative">
              <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground shrink-0" />
              <Input
                placeholder="Name, E-Mail oder Stadt..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 h-8 text-sm"
              />
            </div>
            <div className="flex gap-1.5 flex-wrap">
              <button
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                Alle
              </button>
              {kategorien.map(k => (
                <button
                  key={k.record_id}
                  onClick={() => setCategoryFilter(categoryFilter === k.record_id ? 'all' : k.record_id)}
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors ${
                    categoryFilter === k.record_id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  {k.fields.kategorie_name ?? '—'}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-border max-h-[520px] overflow-y-auto">
            {filteredPersonen.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-muted-foreground">
                <IconUsers size={32} className="mb-2 opacity-20" stroke={1.5} />
                <p className="text-sm">Keine Personen gefunden</p>
              </div>
            ) : filteredPersonen.map(person => {
              const initials = [person.fields.vorname, person.fields.nachname]
                .filter(Boolean).map(s => s![0].toUpperCase()).join('') || '?';
              const isSelected = selectedPersonId === person.record_id;
              return (
                <button
                  key={person.record_id}
                  onClick={() => setSelectedPersonId(isSelected ? null : person.record_id)}
                  className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                    isSelected ? 'bg-primary/10' : 'hover:bg-muted/50'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${
                    person.fields.aktiv ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                  }`}>
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-medium text-sm truncate">
                        {[person.fields.vorname, person.fields.nachname].filter(Boolean).join(' ') || '—'}
                      </span>
                      {person.fields.aktiv && (
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                      )}
                    </div>
                    {person.fields.email ? (
                      <p className="text-xs text-muted-foreground truncate">{person.fields.email}</p>
                    ) : person.fields.stadt ? (
                      <p className="text-xs text-muted-foreground truncate">{person.fields.stadt}</p>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: detail */}
        <div className="lg:col-span-2">
          {selectedPerson ? (
            <PersonDetail
              person={selectedPerson}
              kategorienMap={kategorienMap}
              onEdit={() => { setEditPerson(selectedPerson); setPersonDialogOpen(true); }}
              onDelete={() => setDeleteTarget(selectedPerson)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-24 text-muted-foreground bg-muted/20 rounded-2xl border border-dashed border-border">
              <IconUser size={48} className="mb-3 opacity-20" stroke={1.5} />
              <p className="text-sm font-medium">Person auswählen</p>
              <p className="text-xs mt-1">Klicke auf eine Person, um Details anzuzeigen</p>
            </div>
          )}
        </div>
      </div>

      {/* Categories section */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold flex items-center gap-2">
            <IconTag size={16} className="shrink-0 text-muted-foreground" />
            Kategorien
          </h2>
          <Button variant="outline" size="sm" onClick={() => setKategorienDialogOpen(true)}>
            <IconPlus size={14} className="mr-1 shrink-0" />
            <span className="hidden sm:inline">Neue Kategorie</span>
            <span className="sm:hidden">Neu</span>
          </Button>
        </div>
        {kategorien.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm bg-muted/20 rounded-2xl border border-dashed border-border">
            Noch keine Kategorien vorhanden. Erstelle die erste Kategorie!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {kategorien.map(k => {
              const count = personen.filter(p => {
                const ids = getCategoryIds(p.fields.zugeordnete_kategorien as unknown);
                return ids.includes(k.record_id);
              }).length;
              const isActive = categoryFilter === k.record_id;
              return (
                <button
                  key={k.record_id}
                  className={`text-left bg-card rounded-xl border p-4 transition-colors ${
                    isActive ? 'border-primary/50 bg-primary/5' : 'border-border hover:bg-muted/40'
                  }`}
                  onClick={() => setCategoryFilter(isActive ? 'all' : k.record_id)}
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <span className="font-medium text-sm truncate min-w-0">{k.fields.kategorie_name ?? '—'}</span>
                    <Badge variant="secondary" className="shrink-0 text-xs">{count}</Badge>
                  </div>
                  {k.fields.kategorie_beschreibung && (
                    <p className="text-xs text-muted-foreground line-clamp-2">{k.fields.kategorie_beschreibung}</p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Dialogs */}
      <PersonenDialog
        open={personDialogOpen}
        onClose={() => { setPersonDialogOpen(false); setEditPerson(null); }}
        onSubmit={async (fields) => {
          if (editPerson) {
            await LivingAppsService.updatePersonenEntry(editPerson.record_id, fields);
          } else {
            await LivingAppsService.createPersonenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editPerson?.fields}
        kategorienList={kategorien}
        enablePhotoScan={AI_PHOTO_SCAN['Personen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Personen']}
      />

      <KategorienDialog
        open={kategorienDialogOpen}
        onClose={() => setKategorienDialogOpen(false)}
        onSubmit={async (fields) => {
          await LivingAppsService.createKategorienEntry(fields);
          fetchAll();
        }}
        enablePhotoScan={AI_PHOTO_SCAN['Kategorien']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kategorien']}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Person löschen"
        description={`Soll ${deleteTarget?.fields.vorname ?? ''} ${deleteTarget?.fields.nachname ?? ''} wirklich gelöscht werden? Diese Aktion kann nicht rückgängig gemacht werden.`}
        onConfirm={handleDeletePerson}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function PersonDetail({
  person,
  kategorienMap,
  onEdit,
  onDelete,
}: {
  person: EnrichedPersonen;
  kategorienMap: Map<string, Kategorien>;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const initials = [person.fields.vorname, person.fields.nachname]
    .filter(Boolean).map(s => s![0].toUpperCase()).join('') || '?';

  const categories = useMemo(() => {
    const ids = getCategoryIds(person.fields.zugeordnete_kategorien as unknown);
    return ids.map(id => kategorienMap.get(id)).filter((c): c is Kategorien => !!c);
  }, [person, kategorienMap]);

  const hasContact = person.fields.email || person.fields.telefon || person.fields.webseite;
  const hasAddress = person.fields.strasse || person.fields.stadt || person.fields.standort;
  const hasDates = person.fields.geburtsdatum || person.fields.termin;

  return (
    <div className="bg-card rounded-2xl border border-border overflow-hidden">
      {/* Header */}
      <div className="p-6 border-b border-border">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold shrink-0 ${
              person.fields.aktiv ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
            }`}>
              {initials}
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-lg truncate">
                {[person.fields.vorname, person.fields.nachname].filter(Boolean).join(' ') || '—'}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                  person.fields.aktiv ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${person.fields.aktiv ? 'bg-green-500' : 'bg-gray-400'}`} />
                  {person.fields.aktiv ? 'Aktiv' : 'Inaktiv'}
                </span>
                {person.fields.alter != null && (
                  <span className="text-xs text-muted-foreground">{person.fields.alter} Jahre</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={onEdit}>
              <IconPencil size={14} className="mr-1 shrink-0" />
              <span className="hidden sm:inline">Bearbeiten</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onDelete}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <IconTrash size={14} className="shrink-0" />
            </Button>
          </div>
        </div>
      </div>

      {/* Content grid */}
      <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
        {/* Contact */}
        {hasContact && (
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Kontakt</h3>
            <div className="space-y-2">
              {person.fields.email && (
                <a
                  href={`mailto:${person.fields.email}`}
                  className="flex items-center gap-2 text-sm hover:text-primary transition-colors min-w-0"
                >
                  <IconMail size={14} className="shrink-0 text-muted-foreground" />
                  <span className="truncate">{person.fields.email}</span>
                </a>
              )}
              {person.fields.telefon && (
                <a
                  href={`tel:${person.fields.telefon}`}
                  className="flex items-center gap-2 text-sm hover:text-primary transition-colors min-w-0"
                >
                  <IconPhone size={14} className="shrink-0 text-muted-foreground" />
                  <span className="truncate">{person.fields.telefon}</span>
                </a>
              )}
              {person.fields.webseite && (
                <a
                  href={person.fields.webseite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm hover:text-primary transition-colors min-w-0"
                >
                  <IconWorld size={14} className="shrink-0 text-muted-foreground" />
                  <span className="truncate">{person.fields.webseite}</span>
                </a>
              )}
            </div>
          </div>
        )}

        {/* Address */}
        {hasAddress && (
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Adresse</h3>
            <div className="flex items-start gap-2 text-sm min-w-0">
              <IconMapPin size={14} className="shrink-0 text-muted-foreground mt-0.5" />
              <div className="min-w-0">
                {(person.fields.strasse || person.fields.hausnummer) && (
                  <p className="truncate">
                    {[person.fields.strasse, person.fields.hausnummer].filter(Boolean).join(' ')}
                  </p>
                )}
                {(person.fields.postleitzahl || person.fields.stadt) && (
                  <p className="truncate">
                    {[person.fields.postleitzahl, person.fields.stadt].filter(Boolean).join(' ')}
                  </p>
                )}
                {person.fields.standort?.info && (
                  <p className="text-xs text-muted-foreground truncate mt-0.5">{person.fields.standort.info}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Dates */}
        {hasDates && (
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Termine</h3>
            <div className="space-y-2">
              {person.fields.geburtsdatum && (
                <div className="flex items-center gap-2 text-sm flex-wrap">
                  <IconCalendar size={14} className="shrink-0 text-muted-foreground" />
                  <span className="text-muted-foreground">Geburtstag:</span>
                  <span>{formatDate(person.fields.geburtsdatum)}</span>
                </div>
              )}
              {person.fields.termin && (
                <div className="flex items-center gap-2 text-sm flex-wrap">
                  <IconCalendar size={14} className="shrink-0 text-muted-foreground" />
                  <span className="text-muted-foreground">Nächster Termin:</span>
                  <span className="font-medium">{formatDate(person.fields.termin)}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Categories */}
        {categories.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Kategorien</h3>
            <div className="flex flex-wrap gap-1.5">
              {categories.map(cat => (
                <span
                  key={cat.record_id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary text-xs font-medium rounded-full"
                >
                  <IconTag size={11} className="shrink-0" />
                  {cat.fields.kategorie_name}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Notes */}
        {person.fields.notizen && (
          <div className="sm:col-span-2">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Notizen</h3>
            <p className="text-sm text-foreground whitespace-pre-wrap">{person.fields.notizen}</p>
          </div>
        )}

        {/* Document */}
        {person.fields.dokument && (
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Dokument</h3>
            <a
              href={person.fields.dokument}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
            >
              <IconFileText size={14} className="shrink-0" />
              Dokument öffnen
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="lg:col-span-2 h-96 rounded-2xl" />
      </div>
      <Skeleton className="h-32 rounded-2xl" />
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">{error.message}</p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>Erneut versuchen</Button>
    </div>
  );
}
