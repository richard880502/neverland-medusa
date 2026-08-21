// Adds a TWD price to every variant's price set, using the same numeric
// amount currently (mistakenly) stored only as EUR by migrate-products.js.
// This does NOT change the EUR amount - it adds a second, correct TWD price
// alongside it, so the storefront can query with the Taiwan region and get
// real NT$ prices instead of "price unavailable".
const MEDUSA_URL = 'http://localhost:9000';
const EMAIL = 'automation@neverland-migration.local';
const PASSWORD = 'MigrationBot!2026';

async function getToken() {
  const res = await fetch(`${MEDUSA_URL}/auth/user/emailpass`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const data = await res.json();
  return data.token;
}

async function main() {
  const token = await getToken();
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  let offset = 0;
  const limit = 50;
  let total = Infinity;
  let updated = 0;
  let skipped = 0;

  while (offset < total) {
    const listRes = await fetch(
      `${MEDUSA_URL}/admin/products?limit=${limit}&offset=${offset}&fields=id,title,*variants,*variants.prices`,
      { headers }
    );
    const listData = await listRes.json();
    total = listData.count;

    for (const product of listData.products) {
      for (const variant of product.variants || []) {
        const eurPrice = (variant.prices || []).find((p) => p.currency_code === 'eur');
        const hasTwd = (variant.prices || []).some((p) => p.currency_code === 'twd');

        if (!eurPrice || hasTwd) {
          skipped++;
          continue;
        }

        const newPrices = (variant.prices || []).map((p) => ({
          currency_code: p.currency_code,
          amount: p.amount,
          ...(p.rules && Object.keys(p.rules).length ? { rules: p.rules } : {}),
        }));
        newPrices.push({ currency_code: 'twd', amount: eurPrice.amount });

        const updateRes = await fetch(`${MEDUSA_URL}/admin/products/${product.id}/variants/${variant.id}`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ prices: newPrices }),
        });

        if (!updateRes.ok) {
          const errText = await updateRes.text();
          console.error(`FAILED ${product.title} / variant ${variant.id}: ${errText.slice(0, 200)}`);
        } else {
          updated++;
        }
      }
    }

    offset += limit;
  }

  console.log(`Done. Updated ${updated} variants, skipped ${skipped} (no EUR price or already had TWD).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
