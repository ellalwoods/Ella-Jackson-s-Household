import { useState } from 'react';
import { addDays, DOW, key } from '../lib/dates';
import { BLANK_PICK, BucketUse, EAT_OUT, eatOutName, HouseholdData, Meal, MEAL_LABEL, MEALS, money, norm, occurs, OWNERS, Place, PLACE_KIND_LABEL, Recipe, uid, mealRecipes } from '../lib/model';
import { costContext, mealRecipe, recipeCost, searchRecipes } from '../lib/food';
import Sheet from './Sheet';
import RecipeView from './RecipeView';
import BucketPickDialog from './BucketPickDialog';
import { PlaceDialog } from './PlacesPage';
import type { Update } from '../Household';

interface Props { D: HouseholdData; update: Update; mon: Date }

/** Meals that always get a slot on the plan; the others fold away until used. */
const ALWAYS: Meal[] = ['lunch', 'dinner'];

export default function WeekTable({ D, update, mon }: Props) {
  /** Open slot as `${dateKey}|${meal}`. */
  const [picker, setPicker] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  /** Slot whose bucket items are being picked. */
  const [picking, setPicking] = useState<string | null>(null);
  /** Saving a typed "where" as a new place, for this slot. */
  const [newPlace, setNewPlace] = useState<{ slot: string; name: string } | null>(null);
  /** Breakfast or "other" slots opened for adding, though nothing is planned there yet. */
  const [shown, setShown] = useState<Set<string>>(new Set());
  /** Slot getting an extra bucket, for that meal only. */
  const [addingBucket, setAddingBucket] = useState<string | null>(null);
  /** A planned meal open to read its recipe. */
  const [viewing, setViewing] = useState<string | null>(null);
  const openPicker = (slot: string) => { setPicker(slot); setQuery(''); setIdx(0); };

  const tk = key(new Date());
  const rBy = new Map(D.recipes.map(r => [r.id, r]));
  const prices = costContext(D);
  const cost = (r: Recipe, slot?: string) => (slot ? recipeCost(mealRecipe(D, r, slot), prices, D.picks[slot]) : recipeCost(r, prices));

  const days = DOW.map((dow, i) => {
    const d = addDays(mon, i), k = key(d);
    const meals = MEALS.map(meal => ({ meal, slot: k + '|' + meal, r: rBy.get(D.plan[k]?.[meal] ?? ''), out: D.plan[k]?.[meal] === EAT_OUT }));
    const chores = D.chores.filter(c => occurs(c, d)).map(c => {
      const dk = k + '|' + c.id;
      return { c, dk, done: !!D.done[dk], p: OWNERS[c.person] };
    });
    return { k, dow, dateNum: d.getDate(), meals, isToday: k === tk, chores };
  });

  const planned = days.flatMap(d => d.meals.filter(m => m.r));
  const eatingOut = days.reduce((a, d) => a + d.meals.filter(m => m.out).length, 0);
  const mealTotal = planned.reduce((a, m) => a + cost(m.r!, m.slot), 0);
  const allChores = days.flatMap(d => d.chores);

  // Picker: recipes tagged for this meal first (only those until you search), then name matches, then alphabetical.
  const pickMeal = (picker?.split('|')[1] ?? 'dinner') as Meal;
  const pq = norm(query);
  const tagged = (r: Recipe) => r.meals.includes(pickMeal);
  const meals = mealRecipes(D);
  const anyTagged = meals.some(tagged);
  const matches = searchRecipes(meals, query)
    .filter(r => pq || !anyTagged || tagged(r))
    .sort((a, b) => (+tagged(b) - +tagged(a)) || (norm(b.name).startsWith(pq) ? 1 : 0) - (norm(a.name).startsWith(pq) ? 1 : 0) || a.name.localeCompare(b.name));
  const pIdx = Math.min(idx, Math.max(0, matches.length - 1));
  const canCreate = !!pq && !meals.some(r => norm(r.name) === pq);

  const close = () => { setPicker(null); setQuery(''); };
  const setMeal = (slot: string, rid: string | null) => {
    const [k, meal] = slot.split('|') as [string, Meal];
    const changed = (D.plan[k]?.[meal] ?? null) !== rid;
    update(x => {
      const p = { ...(x.plan[k] ?? {}) };
      if (rid) p[meal] = rid; else delete p[meal];
      if (Object.keys(p).length) x.plan[k] = p; else delete x.plan[k];
      // Picks belong to the recipe that was there.
      if (changed) { delete x.picks[slot]; delete x.slotBuckets[slot]; delete x.eatOut[slot]; delete x.eatOutPlace[slot]; }
    });
    close();
    // A recipe with buckets asks straight away which items to use.
    const r = rid ? D.recipes.find(z => z.id === rid) : null;
    if (r?.buckets?.length && changed) setPicking(slot);
  };
  /** Plan a meal out at a saved place. */
  const choosePlace = (slot: string, p: Place) => {
    const [k, meal] = slot.split('|') as [string, Meal];
    update(x => {
      x.plan[k] = { ...(x.plan[k] ?? {}), [meal]: EAT_OUT };
      delete x.picks[slot]; delete x.slotBuckets[slot];
      x.eatOut[slot] = p.name;
      x.eatOutPlace[slot] = p.id;
    });
    close();
  };
  const placeLine = (p: Place) => [PLACE_KIND_LABEL[p.kind], p.suburb, p.cost ? money(p.cost) + ' pp' : ''].filter(Boolean).join(' · ');
  const createFromPick = () => {
    const n = query.trim(), slot = picker;
    if (!n || !slot) return;
    const id = uid(), meal = slot.split('|')[1] as Meal;
    update(x => { x.recipes.push({ id, name: n, meals: [meal], ingredients: [] }); });
    setMeal(slot, id);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(Math.min(pIdx + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(Math.max(pIdx - 1, 0)); }
    else if (e.key === 'Enter') { if (matches[pIdx]) setMeal(picker!, matches[pIdx].id); else createFromPick(); }
  };

  return (
    <section className="card" style={{ flex: '2 1 560px' }}>
      <div className="week-grid meals-row week-colhead">
        <span style={{ display: 'block' }}>Day</span>
        {MEALS.map(m => <span key={m} className="col-meal">{MEAL_LABEL[m]}</span>)}
        <span className="col-meals"><span>Meals &amp; chores</span></span>
        <span><span className="col-meal">Chores</span><span className="meta">{allChores.filter(c => c.done).length}/{allChores.length} done</span></span>
      </div>

      {days.map(d => (
        <div key={d.k} className="week-grid meals-row week-row" style={{ background: d.isToday ? 'var(--today)' : '#fff' }}>
          <div className="day" style={{ color: d.isToday ? 'var(--ink)' : 'var(--muted)' }}>
            <span className="day-dow">{d.dow}</span>
            <span className="day-num">{d.dateNum}</span>
          </div>

          <div className="meal-slots">
            {d.meals.filter(m => ALWAYS.includes(m.meal) || m.r || m.out || shown.has(m.slot)).map(({ meal, slot, r, out }, mi) => (
              <div key={meal} style={{ position: 'relative', minWidth: 0 }}>
                <button className="slot-btn" onClick={() => (r ? setViewing(slot) : openPicker(slot))} title={r ? 'Open the recipe' : undefined}
                  style={{ borderColor: r || out ? 'transparent' : 'var(--line)', borderStyle: r || out ? 'solid' : 'dashed', background: out ? 'var(--chip)' : r ? 'var(--panel)' : 'transparent' }}>
                  <span className="slot-label">{MEAL_LABEL[meal]}</span>
                  {out ? (<>
                    <span className="slot-name" style={{ fontWeight: 500, color: 'var(--ink)' }}>🍽 {eatOutName(D, slot) || 'Eating out'}</span>
                    {eatOutName(D, slot) && <span className="slot-cost">Eating out{(() => { const p = D.places.find(z => z.id === D.eatOutPlace[slot]); return p?.cost ? ' · ' + money(p.cost) + ' pp' : ''; })()}</span>}
                  </>) : (<>
                    <span className="slot-name" style={{ fontWeight: r ? 500 : 400, color: r ? 'var(--ink)' : 'var(--faint)' }}>{r ? r.name : '+'}</span>
                    {r && <span className="slot-cost">{money(cost(r, slot))}</span>}
                  </>)}
                </button>
                {r && mealRecipe(D, r, slot).buckets?.length ? <BucketLine D={D} recipe={mealRecipe(D, r, slot)} picks={D.picks[slot] ?? {}} onOpen={() => setPicking(slot)} /> : null}
                {picker === slot && (
                  <>
                    <div className="scrim" onClick={close} />
                    <div className={'picker' + (mi >= 2 ? ' picker-right' : '')}>
                      <input className="picker-input" autoFocus value={query} placeholder={'Search ' + MEAL_LABEL[meal].toLowerCase() + ' recipes or ingredients'}
                        onChange={e => { setQuery(e.target.value); setIdx(0); }} onKeyDown={onKey} />
                      {out && (() => {
                        const where = D.eatOut[slot] ?? '', wq = norm(where);
                        const atPlace = D.eatOutPlace[slot];
                        const ps = D.places.filter(p => p.id !== atPlace && (!wq || [p.name, p.suburb, ...(p.tags ?? [])].some(v => norm(v).includes(wq)))).slice(0, 6);
                        const known = D.places.some(p => norm(p.name) === wq);
                        return (<>
                          <input className="field-sm" placeholder="Where? Type or pick a place" aria-label="Where you're eating out"
                            value={where} onChange={e => { const v = e.target.value; update(x => { if (v.trim()) x.eatOut[slot] = v; else delete x.eatOut[slot]; delete x.eatOutPlace[slot]; }); }}
                            onKeyDown={e => { if (e.key === 'Enter') close(); }} />
                          {ps.length > 0 && (
                            <div className="row" style={{ gap: 4 }}>
                              {ps.map(p => <button key={p.id} className="mini-tag" onClick={() => choosePlace(slot, p)} title={placeLine(p)}>{p.name}</button>)}
                            </div>
                          )}
                          {where.trim() && !atPlace && !known && (
                            <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setNewPlace({ slot, name: where.trim() })}>Save “{where.trim()}” to Places</button>
                          )}
                        </>);
                      })()}
                      <div className="picker-list">
                        {matches.slice(0, 50).map((m, i) => (
                          <button key={m.id} className="picker-item" onClick={() => setMeal(slot, m.id)}
                            style={{ background: i === pIdx ? 'var(--hover)' : 'transparent' }}>
                            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, whiteSpace: 'normal' }}>
                              <span style={{ fontSize: 14, fontWeight: 500 }}>{m.name}</span>
                              <span style={{ fontSize: 12 }} className="muted">
                                {pq && !norm(m.name).includes(pq) ? 'Uses ' + m.ingredients.filter(g => norm(g.name).includes(pq)).map(g => g.name).join(', ') : m.ingredients.length + ' ingredients'}
                                {!m.meals.includes(meal) && m.meals.length ? ' · ' + m.meals.map(x => MEAL_LABEL[x]).join(', ') : ''}
                              </span>
                            </span>
                            <span style={{ fontSize: 13 }} className="muted">{money(cost(m))}</span>
                          </button>
                        ))}
                        {!matches.length && !(pq && D.places.some(p => [p.name, p.suburb, ...(p.tags ?? [])].some(v => norm(v).includes(pq)))) && <span style={{ fontSize: 13, padding: '8px 10px' }} className="muted">No recipes or places match.</span>}
                        {(() => {
                          // Typing a name also finds saved places, to plan a meal out there.
                          const ps = pq ? D.places.filter(p => [p.name, p.suburb, ...(p.tags ?? [])].some(v => norm(v).includes(pq))).slice(0, 8) : [];
                          return ps.length > 0 && (<>
                            <span className="picker-group">Places</span>
                            {ps.map(p => (
                              <button key={p.id} className="picker-item" onClick={() => choosePlace(slot, p)}>
                                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, whiteSpace: 'normal' }}>
                                  <span style={{ fontSize: 14, fontWeight: 500 }}>🍽 {p.name}</span>
                                  <span style={{ fontSize: 12 }} className="muted">{placeLine(p)}</span>
                                </span>
                              </button>
                            ))}
                          </>);
                        })()}
                      </div>

                      <div className="picker-actions">
                        {canCreate && <button className="pill-sm dark" onClick={createFromPick}>+ New “{query}”</button>}
                        {!out && <button className="pill-sm" onClick={() => { setMeal(slot, EAT_OUT); setPicker(slot); }}>🍽 Eat out</button>}
                        {r && <button className="pill-sm" onClick={() => { close(); setAddingBucket(slot); }} title="Add a bucket, like vegetables, to this meal only">🪣 Add a bucket</button>}
                        {(r || out) && <button className="pill-sm" onClick={() => setMeal(slot, null)}>Clear</button>}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ))}
            {(() => {
              const folded = d.meals.filter(m => !ALWAYS.includes(m.meal) && !m.r && !m.out && !shown.has(m.slot));
              return folded.length ? (
                <div className="slot-more">
                  {folded.map(m => (
                    <button key={m.meal} className="link-btn" onClick={() => { setShown(s => new Set(s).add(m.slot)); setPicker(m.slot); setQuery(''); setIdx(0); }}>+ {MEAL_LABEL[m.meal]}</button>
                  ))}
                </div>
              ) : null;
            })()}
          </div>

          <div className="chores-cell">
            {d.chores.map(({ c, dk, done, p }) => (
              <button key={c.id} className="chore-chip" style={{ background: p.tint, color: p.ink, opacity: done ? 0.5 : 1 }}
                onClick={() => update(x => { if (x.done[dk]) delete x.done[dk]; else x.done[dk] = 1; })}>
                <span className="chore-check" style={{ borderColor: p.color, background: done ? p.color : 'transparent' }}>{done ? '✓' : ''}</span>
                <span style={{ textDecoration: done ? 'line-through' : 'none' }}>{c.name}</span>
              </button>
            ))}
            {!d.chores.length && <span style={{ fontSize: 13, color: 'var(--faint)' }}>—</span>}
          </div>
        </div>
      ))}

      <div className="week-foot">
        <span>{planned.length} meal{planned.length === 1 ? '' : 's'} planned · {money(mealTotal)} · {money(mealTotal / 2)} each{eatingOut ? ' · ' + eatingOut + ' eating out' : ''}</span>
        <span style={{ display: 'flex', gap: 12 }}>
          <span className="legend"><span className="dot8" style={{ background: '#E886B8' }} />Ella</span>
          <span className="legend"><span className="dot8" style={{ background: '#2A9E80' }} />Jackson</span>
          <span className="legend"><span className="dot8" style={{ background: '#8FB8DE' }} />Both</span>
        </span>
      </div>
      {picking && (() => {
        const [k, meal] = picking.split('|') as [string, Meal];
        const base = rBy.get(D.plan[k]?.[meal] ?? '');
        const r = base && mealRecipe(D, base, picking);
        const day = days.find(d => d.k === k);
        return r ? (
          <BucketPickDialog key={JSON.stringify(r.buckets)} D={D} recipe={r} label={(day?.dow ?? '') + ' ' + MEAL_LABEL[meal].toLowerCase()} picks={D.picks[picking] ?? {}}
            onSave={p => update(x => { x.picks[picking] = p; })} onClose={() => setPicking(null)} />
        ) : null;
      })()}
      {viewing && (() => {
        const [k, meal] = viewing.split('|') as [string, Meal];
        const base = rBy.get(D.plan[k]?.[meal] ?? '');
        if (!base) return null;
        const r = mealRecipe(D, base, viewing), day = days.find(d => d.k === k), slot = viewing;
        return (
          <Sheet title={(day ? day.dow + ' ' + day.dateNum + ' · ' : '') + MEAL_LABEL[meal]} onClose={() => setViewing(null)}>
            <div className="detail recipe-sheet">
              <RecipeView D={D} update={update} recipe={r} mon={mon} picks={D.picks[slot] ?? {}} actions={<>
                <button className="pill-sm dark" onClick={() => { setViewing(null); openPicker(slot); }}>Change meal</button>
                {r.buckets?.length ? <button className="pill-sm" onClick={() => { setViewing(null); setPicking(slot); }}>Pick bucket items</button> : null}
                <button className="pill-sm" onClick={() => { setViewing(null); setAddingBucket(slot); }}>🪣 Add a bucket</button>
                <button className="link-btn" onClick={() => { setViewing(null); setMeal(slot, null); }}>Clear</button>
              </>} />
            </div>
          </Sheet>
        );
      })()}
      {addingBucket && (() => {
        const [k, meal] = addingBucket.split('|') as [string, Meal];
        const r = rBy.get(D.plan[k]?.[meal] ?? '');
        const day = days.find(d => d.k === k);
        return r ? (
          <AddBucketSheet D={D} recipe={r} label={(day?.dow ?? '') + ' ' + MEAL_LABEL[meal].toLowerCase()} added={D.slotBuckets[addingBucket] ?? []}
            onChange={uses => update(x => {
              if (uses.length) x.slotBuckets[addingBucket] = uses; else delete x.slotBuckets[addingBucket];
              // Picks beyond a bucket's new count are dropped.
              const all = mealRecipe(x, r, addingBucket).buckets ?? [], p = x.picks[addingBucket];
              if (p) for (const b of Object.keys(p)) { const u = all.find(z => z.bucket === b); if (!u) delete p[b]; else p[b] = p[b].slice(0, u.count); }
            })}
            onPick={() => { const s = addingBucket; setAddingBucket(null); setPicking(s); }}
            onClose={() => setAddingBucket(null)} />
        ) : null;
      })()}
      {newPlace && (
        <PlaceDialog D={D} update={update} place={null} initialName={newPlace.name} onClose={() => setNewPlace(null)}
          onSaved={p => { update(x => { x.eatOutPlace[newPlace.slot] = p.id; x.eatOut[newPlace.slot] = p.name; }); close(); }} />
      )}
    </section>
  );
}

/** Add a bucket to one planned meal only: which bucket and how many items, then pick them. */
function AddBucketSheet({ D, recipe, label, added, onChange, onPick, onClose }: {
  D: HouseholdData; recipe: Recipe; label: string; added: BucketUse[];
  onChange: (uses: BucketUse[]) => void; onPick: () => void; onClose: () => void;
}) {
  const [bucket, setBucket] = useState(() => D.buckets.find(b => !added.some(u => u.bucket === b.id) && !recipe.buckets?.some(u => u.bucket === b.id))?.id ?? D.buckets[0]?.id ?? '');
  const [count, setCount] = useState(1);
  const name = (id: string) => D.buckets.find(b => b.id === id)?.name ?? 'Bucket';
  const add = () => {
    if (!bucket) return;
    const has = added.find(u => u.bucket === bucket);
    onChange(has ? added.map(u => (u.bucket === bucket ? { ...u, count: u.count + count } : u)) : [...added, { bucket, count }]);
    onPick();
  };
  return (
    <Sheet title={'Add to ' + recipe.name} onClose={onClose}>
      <div className="sheet-form">
        <p className="note" style={{ margin: 0 }}>Just for {label}: the recipe itself doesn’t change.</p>
        {added.length > 0 && (
          <div className="row" style={{ gap: 6 }}>
            {added.map(u => (
              <span key={u.bucket} className="mini-tag on">🪣 {u.count} from {name(u.bucket)}
                <button className="mini-tag-x" aria-label={'Remove ' + name(u.bucket)} onClick={() => onChange(added.filter(z => z.bucket !== u.bucket))}>×</button>
              </span>
            ))}
          </div>
        )}
        {D.buckets.length ? (<>
          <label className="field-label">Bucket
            <select className="field-sm" value={bucket} onChange={e => setBucket(e.target.value)} aria-label="Bucket">
              {D.buckets.map(b => <option key={b.id} value={b.id}>{b.name}{recipe.buckets?.some(u => u.bucket === b.id) ? ' (already in the recipe)' : ''}</option>)}
            </select>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="note">How many items</span>
            <div className="seg" role="group" aria-label="How many items">
              {[1, 2, 3, 4].map(n => <button key={n} className={count === n ? 'on' : ''} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}
            </div>
          </div>
          <div className="row" style={{ gap: 12, alignItems: 'center' }}>
            <button className="pill dark" onClick={add}>Add and pick</button>
            <button className="link-btn" onClick={onClose}>{added.length ? 'Done' : 'Cancel'}</button>
          </div>
        </>) : <p className="note">No buckets yet. Make one on the Recipes page (Food › Recipes › Buckets).</p>}
      </div>
    </Sheet>
  );
}

/** Under a planned meal: what's been picked from each bucket, or how many are still to pick. */
function BucketLine({ D, recipe, picks, onOpen }: { D: HouseholdData; recipe: Recipe; picks: Record<string, string[]>; onOpen: () => void }) {
  const parts = (recipe.buckets ?? []).map(u => {
    const b = D.buckets.find(z => z.id === u.bucket), all = (picks[u.bucket] ?? []).slice(0, u.count);
    const got = all.filter(n => n !== BLANK_PICK);
    return b ? { name: b.name, got, blanks: all.length - got.length, missing: u.count - all.length } : null;
  }).filter((x): x is { name: string; got: string[]; blanks: number; missing: number } => !!x);
  if (!parts.length) return null;
  const todo = parts.some(p => p.missing > 0);
  return (
    <button className={'bucket-line' + (todo ? ' todo' : '')} onClick={onOpen} title="Choose bucket items">
      {parts.map((p, i) => (
        <span key={i}>
          🪣 {p.got.length ? p.name + ': ' + p.got.join(', ') : ''}{p.blanks ? (p.got.length ? ' + ' : p.name + ': ') + p.blanks + ' blank' + (p.blanks > 1 ? 's' : '') : ''}{p.missing > 0 ? (p.got.length || p.blanks ? ' · ' : '') + 'Pick ' + p.missing + (p.got.length || p.blanks ? ' more' : ' from ' + p.name) : ''}
        </span>
      ))}
    </button>
  );
}
