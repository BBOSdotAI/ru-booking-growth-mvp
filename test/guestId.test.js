import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { extractCccd, extractGuestName, maskCccd, redactIdNumbers } from '../src/guestId.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cccd-'));
process.env.DB_FILE = path.join(tmp, 'test.sqlite');
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
const { db } = await import('../src/db.js');
const { handleCustomerAction } = await import('../src/botEngine.js');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ID = '056090001234';

test('CCCD validation, masking and name parsing', () => {
  assert.equal(extractCccd(`CCCD ${ID}`), ID);
  assert.equal(extractCccd('056 090 001 234'), ID);
  for (const bad of ['05609000123', '156090001234', '097090001234', '056990001234', '0903123456 22/12']) {
    assert.equal(extractCccd(bad), '', bad);
  }
  assert.equal(maskCccd(ID), '056*******34');
  assert.equal(redactIdNumbers(`id ${ID}.`), 'id 056*******34.');
  assert.ok(!redactIdNumbers('05609000123', { strict: true }).includes('05609000123'));
  assert.equal(extractGuestName(`Nguyễn Văn Minh, CCCD: ${ID}`), 'Nguyễn Văn Minh');
  assert.equal(extractGuestName('tên là nguyễn tuấn anh'), 'Nguyễn Tuấn Anh');
  assert.equal(extractGuestName('giờ check in mấy giờ'), '');
});

let n = 0;
async function startQuoted(brandId) {
  const leadId = `sim_test_${brandId}_${++n}`;
  const send = (extra) => handleCustomerAction({ leadId, brandId, repId: 'test', ...extra });
  await send({ text: `/start brand_${brandId}__test`, phone: '0909888686' });
  const lead = () => db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  const sku = brandId === 'serein_spa' ? null : 'HT001';
  if (sku) {
    await send({ callbackData: `cb@${brandId}:pick_sku:${sku}` });
    await send({ callbackData: `cb@${brandId}:date:2027-03-0${n}:2027-03-0${n + 1}` });
    await send({ callbackData: `cb@${brandId}:guests:2` });
  }
  if (!sku) {
    await send({ callbackData: `cb@${brandId}:pick_sku:SP001` });
    await send({ callbackData: `cb@${brandId}:date_slot:2027-03-10` });
    await send({ callbackData: `cb@${brandId}:slot:14:00` });
  }
  const bookings = () => db.prepare('SELECT * FROM bookings WHERE lead_id = ?').all(leadId);
  return { leadId, send, lead, bookings };
}

test('lodging confirm collects name + CCCD, then books with masked summary', async () => {
  const { leadId, send, lead, bookings } = await startQuoted('still_saigon');
  const ask = await send({ callbackData: 'cb@still_saigon:confirm_booking' });
  assert.equal(ask.tag, 'ask_id');
  assert.equal(lead().bot_state, 'AWAIT_ID');

  const bad = await send({ text: '05609000123' });
  assert.match(bad.text, /chưa hợp lệ/);
  assert.equal(bookings().length, 0);

  const onlyId = await send({ text: ID });
  assert.equal(onlyId.tag, 'ask_id');
  assert.match(onlyId.text, /họ và tên/);

  await send({ text: 'nguyễn văn minh' });
  const [b] = bookings();
  assert.equal(b.guest_name, 'Nguyễn Văn Minh');
  assert.equal(b.guest_cccd_masked, '056*******34');

  const dump = JSON.stringify(['messages', 'leads', 'bookings', 'decision_traces', 'learning_proposals', 'intent_telemetry_logs', 'customer_context_versions']
    .map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
  assert.ok(!dump.includes(ID), 'raw CCCD leaked outside guest_ids');
  assert.ok(!dump.includes('05609000123'), 'mistyped ID leaked');
  assert.match(dump, /CCCD: `056\*{7}34`/);
  assert.equal(db.prepare('SELECT cccd FROM guest_ids WHERE lead_id = ?').get(leadId).cccd, ID);
});

test('one-message happy path and demo quick button', async () => {
  const a = await startQuoted('still_saigon');
  await a.send({ callbackData: 'cb@still_saigon:confirm_booking' });
  await a.send({ text: `Trần Thị Hoa, ${ID}` });
  assert.equal(a.bookings()[0]?.guest_name, 'Trần Thị Hoa');

  const b = await startQuoted('still_saigon');
  await b.send({ callbackData: 'cb@still_saigon:confirm_booking' });
  await b.send({ callbackData: 'cb@still_saigon:quick_id' });
  assert.equal(b.bookings().length, 1);
});

test('non-lodging brand is not asked for CCCD', async () => {
  const { send, bookings } = await startQuoted('serein_spa');
  const res = await send({ callbackData: 'cb@serein_spa:confirm_booking' });
  assert.equal(bookings().length, 1, res.text);
});
