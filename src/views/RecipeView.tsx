import { useState } from 'react';
import { key } from '../lib/dates';
import { BLANK_PICK, HouseholdData, ManualShopItem, MEAL_LABEL, money, norm, Recipe, STATE_COLORS, uid } from '../lib/model';
import { costContext, fmtQty, isStocked, miniCost, pantryKey, recipeCost, shoppingList } from '../lib/food';
import type { Update } from '../Household';
import { safeLink } from './RecipeEditor';

interface Props {
  D: HouseholdData;
  update: Update;
  recipe: Recipe;
  /** The week whose shopping list "Add to the shopping list" adds to. */
  mon: Date;
  /** Bucket items picked for this meal, when opened from the week plan. */
  picks?: Record<string, string[]>;
  /** Extra lines under the title, e.g. "On Sun dinner". */
  meta?: string[];
  /** Buttons under the title (Edit, Change meal…). */
  actions?: React.ReactNode;
}

/**
 * A recipe to read: what it costs, its ingredients (coloured by what's in the pantry),
 * its buckets and method, and a button to put what's missing on the shopping list.
 */
export default function RecipeView({ D, update, recipe: r, mon, picks, meta = [], actions }: Props) {
  const prices = costContext(D);
  const pantry = new Map(D.pantry.map(c => [pantryKey(c.name), c]));
  const inPantry = (name: string) => pantry.get(pantryKey(name));
  const link = safeLink(r.link), cost = r.mini ? miniCost(r, prices) : recipeCost(r, prices, picks);
  const [added, setAdded] = useState<number | null>(null);

  // What "Add to the shopping list" would add: ingredients (and picked bucket items) that
  // aren't in the pantry or already on this week's list. Staples are left to the pantry.
  const listed = new Set(shoppingList(D, mon).items.map(i => pantryKey(i.name)));
  const bucketItems = (r.buckets ?? []).flatMap(u => {
    const b = D.buckets.find(z => z.id === u.bucket);
    return (picks?.[u.bucket] ?? []).slice(0, u.count).filter(n => n !== BLANK_PICK)
      .map(n => b?.items.find(g => norm(g.name) === norm(n)) ?? { name: n })
      .filter(g => !('recipe' in g && g.recipe));
  });
  const missing = [...r.ingredients, ...bucketItems].filter((g, i, all) => {
    const k = pantryKey(g.name);
    return all.findIndex(x => pantryKey(x.name) === k) === i && !listed.has(k) && !isStocked(inPantry(g.name)) && !prices.staples.has(norm(g.name));
  });
  const addMissing = () => {
    const wk = key(mon);
    const items: ManualShopItem[] = missing.map(g => {
      const m: ManualShopItem = { id: uid(), name: g.name };
      if (g.qty && g.unit) { m.qty = g.qty; m.unit = g.unit; }
      return m;
    });
    update(x => { x.shopExtras[wk] = [...(x.shopExtras[wk] ?? []), ...items]; });
    setAdded(items.length);
  };

  const lines = [
    cost !== null && cost !== undefined ? (r.mini ? money(cost) + ' a batch' : money(cost) + ' a meal · ' + money(cost / 2) + ' each') : '',
    ...(r.mini ? [] : [r.meals.map(m => MEAL_LABEL[m]).join(' · ')]),
    ...meta,
  ].filter(Boolean);
  const hasList = r.ingredients.length > 0 || bucketItems.length > 0;
  // Always there for meal recipes, so it's easy to find; says so when there's nothing to add.
  const toList = !r.mini && hasList && (
    missing.length
      ? <button className="pill-sm dark" onClick={addMissing}>🛒 Add {missing.length} ingredient{missing.length === 1 ? '' : 's'} to shopping list</button>
      : <button className="pill-sm" disabled title="Everything is already on the shopping list or in the pantry">✓ {added ? 'Added to shopping list' : 'All on the shopping list'}</button>
  );

  return (
    <>
      <h2 className="detail-title">{r.name}</h2>
      {lines.length > 0 && <div className="detail-meta">{lines.join(' · ')}</div>}
      {(r.tags ?? []).length > 0 && <div className="row" style={{ gap: 4 }}>{r.tags!.map(t => <span key={t} className="mini-tag dense">{t}</span>)}</div>}
      {(actions || link || toList) && (
        <div className="detail-actions">
          {toList}
          {actions}
          {link && <a className="pill-sm detail-link" href={link} target="_blank" rel="noopener noreferrer">Open recipe ↗</a>}
        </div>
      )}

      <section className="detail-sec">
        <div className="sec-label">Ingredients</div>
        {r.ingredients.map((g, i) => {
          const c = inPantry(g.name);
          const dot = !c ? 'var(--extra)' : isStocked(c) ? STATE_COLORS.Full : STATE_COLORS.Replace;
          return (
            <div key={i} className="ing-line">
              <span className="dot8" style={{ background: dot }} />
              <span className="ing-line-name">{g.name}</span>
              <span className="ing-line-qty">{prices.staples.has(norm(g.name)) ? 'staple' : g.qty && g.unit ? fmtQty(g.qty, g.unit) : ''}</span>
            </div>
          );
        })}
        {(r.buckets ?? []).map(u => {
          const b = D.buckets.find(z => z.id === u.bucket);
          if (!b) return null;
          const got = (picks?.[u.bucket] ?? []).slice(0, u.count).filter(n => n !== BLANK_PICK);
          return (
            <div key={u.bucket} className="ing-line">
              <span className="dot8" style={{ background: '#C3A8DE' }} />
              <span className="ing-line-name">{got.length ? b.name + ': ' + got.join(', ') : 'Pick ' + u.count + ' from ' + b.name}</span>
              <span className="ing-line-qty">bucket</span>
            </div>
          );
        })}
        {!r.ingredients.length && !r.buckets?.length && <p className="note">No ingredients yet. Edit the recipe on the Recipes page to add them.</p>}
        {r.ingredients.length > 0 && (
          <div className="note detail-legend">
            <span><span className="dot6" style={{ background: STATE_COLORS.Full }} /> In stock</span>
            <span><span className="dot6" style={{ background: STATE_COLORS.Replace }} /> Low</span>
            <span><span className="dot6" style={{ background: 'var(--extra)' }} /> Not stocked</span>
          </div>
        )}
        {toList && !missing.length && <p className="note" style={{ margin: '10px 0 0' }}>Everything in this recipe is on the shopping list or in the pantry.</p>}
      </section>

      {r.method && (
        <section className="detail-sec">
          <div className="sec-label">Method</div>
          <div className="method-text">{r.method}</div>
        </section>
      )}
    </>
  );
}
