import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import { sql } from 'drizzle-orm';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { getDb } from '../src/db';
import {
  externalWidgetCache,
  financeBalances,
  lifeSpendingTx,
  vitaminStock,
} from '../src/db/schema';
import { sha256Short } from '../src/lib/life/ingest';
import { categoriseUkMerchant } from '../src/lib/life/helpers';

async function main() {
  const db = getDb();
  console.log('1. Creating unified hub live-state tables (if not exists)...');

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS device_battery_state (
      device_key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      percent INTEGER,
      is_charging BOOLEAN,
      power_source TEXT,
      extra_json JSONB,
      source TEXT NOT NULL DEFAULT 'mac_agent',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS reminders_live_snapshot (
      id TEXT PRIMARY KEY DEFAULT 'active',
      items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      counts_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS vitamin_stock (
      name TEXT PRIMARY KEY,
      per_day INTEGER NOT NULL DEFAULT 1,
      count INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#0A84FF',
      reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS finance_balances (
      account_key TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      balance_gbp DOUBLE PRECISION NOT NULL DEFAULT 0,
      payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS external_widget_cache (
      cache_key TEXT PRIMARY KEY,
      payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const scriptableDir = path.join(
    os.homedir(),
    'Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents',
  );

  // 2. Seed Vitamin Stock from VitaminsStock_v2.json
  const vitPath = path.join(scriptableDir, 'VitaminsStock_v2.json');
  if (fs.existsSync(vitPath)) {
    const raw = JSON.parse(fs.readFileSync(vitPath, 'utf-8')) as {
      vitamins?: Array<{
        name: string;
        perDay?: number;
        count?: number;
        color?: string;
        reminderSent?: boolean;
      }>;
    };
    for (const v of raw.vitamins ?? []) {
      await db
        .insert(vitaminStock)
        .values({
          name: v.name,
          perDay: v.perDay ?? 1,
          count: v.count ?? 0,
          color: v.color ?? '#0A84FF',
          reminderSent: Boolean(v.reminderSent),
        })
        .onConflictDoUpdate({
          target: vitaminStock.name,
          set: {
            perDay: v.perDay ?? 1,
            count: v.count ?? 0,
            color: v.color ?? '#0A84FF',
            reminderSent: Boolean(v.reminderSent),
            updatedAt: new Date(),
          },
        });
    }
    console.log(`Seeded ${raw.vitamins?.length ?? 0} vitamin stock items.`);
  }

  // 3. Seed Savings Balance from savings_widget_cache.json
  const savPath = path.join(scriptableDir, 'savings_widget_cache.json');
  if (fs.existsSync(savPath)) {
    const raw = JSON.parse(fs.readFileSync(savPath, 'utf-8')) as {
      rawBalance?: number;
      displayValue?: string;
      accounts?: Array<Record<string, unknown>>;
    };
    await db
      .insert(financeBalances)
      .values({
        accountKey: 'savings_summary',
        category: 'savings',
        balanceGbp: Number(raw.rawBalance ?? 0),
        payloadJson: raw as Record<string, unknown>,
      })
      .onConflictDoUpdate({
        target: financeBalances.accountKey,
        set: {
          balanceGbp: Number(raw.rawBalance ?? 0),
          payloadJson: raw as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });
    console.log('Seeded savings_summary balance.');
  }

  // 4. Seed Humber Bridge balance
  const humberPath = path.join(scriptableDir, 'humber_balance.json');
  if (fs.existsSync(humberPath)) {
    const raw = JSON.parse(fs.readFileSync(humberPath, 'utf-8')) as { balance?: string };
    const num = parseFloat(String(raw.balance ?? '0').replace(/[^0-9.-]/g, '')) || 0;
    await db
      .insert(financeBalances)
      .values({
        accountKey: 'humber_bridge',
        category: 'humber',
        balanceGbp: num,
        payloadJson: { balance: raw.balance ?? `£${num.toFixed(2)}` },
      })
      .onConflictDoUpdate({
        target: financeBalances.accountKey,
        set: {
          balanceGbp: num,
          payloadJson: { balance: raw.balance ?? `£${num.toFixed(2)}` },
          updatedAt: new Date(),
        },
      });
    console.log(`Seeded humber_bridge balance (£${num.toFixed(2)}).`);
  }

  // 5. Seed Zable CSV rows into life_spending_tx (source = 'zable')
  const zableCsvPath = path.join(scriptableDir, 'zable_log.csv');
  if (fs.existsSync(zableCsvPath)) {
    const lines = fs.readFileSync(zableCsvPath, 'utf-8').split(/\r?\n/);
    let zCount = 0;
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx].trim();
      if (!line || line.toLowerCase().startsWith('date')) continue;
      const [datePart, amtPart] = line.split(',').map((s) => s.trim());
      const amt = parseFloat(amtPart ?? '');
      if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart) || !Number.isFinite(amt) || amt <= 0) {
        continue;
      }
      const id = `tx_${sha256Short(`zable_seed|${idx}|${datePart}|${amt.toFixed(2)}`)}`;
      await db
        .insert(lifeSpendingTx)
        .values({
          id,
          day: datePart,
          occurredAt: new Date(`${datePart}T12:00:00Z`),
          amountGbp: amt,
          merchant: 'Zable Card',
          category: categoriseUkMerchant('Zable Card'),
          source: 'zable',
          isLateSpend: false,
        })
        .onConflictDoNothing();
      zCount++;
    }
    console.log(`Seeded ${zCount} Zable transactions into life_spending_tx.`);
  }

  // 6. Seed Gold 30d history cache if present
  const goldPath = path.join(scriptableDir, 'gold_history_30d.json');
  if (fs.existsSync(goldPath)) {
    const raw = JSON.parse(fs.readFileSync(goldPath, 'utf-8')) as Record<string, unknown>;
    await db
      .insert(externalWidgetCache)
      .values({
        cacheKey: 'gold_spot_30d',
        payloadJson: raw,
      })
      .onConflictDoNothing();
    console.log('Seeded gold_spot_30d history cache.');
  }

  // 7. Seed latest email triage brief if present
  const mailBriefPath = path.join(os.homedir(), 'Scripts/mail-triage/latest_brief.json');
  if (fs.existsSync(mailBriefPath)) {
    const raw = JSON.parse(fs.readFileSync(mailBriefPath, 'utf-8')) as Record<string, unknown>;
    await db
      .insert(externalWidgetCache)
      .values({
        cacheKey: 'email_brief_latest',
        payloadJson: raw,
      })
      .onConflictDoUpdate({
        target: externalWidgetCache.cacheKey,
        set: {
          payloadJson: raw,
          updatedAt: new Date(),
        },
      });
    console.log('Seeded email_brief_latest cache.');
  }

  console.log('Migration & seeding complete.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
