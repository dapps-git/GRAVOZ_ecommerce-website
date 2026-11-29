const fs = require('fs');
const m = require('mongoose');

const uri = fs.readFileSync('.env.local', 'utf8').match(/^MONGODB_URI=(.+)$/m)[1].trim();

m.connect(uri).then(async () => {
  const col = m.connection.db.collection('products');
  const result = await col.updateMany({}, { $set: { discountPrice: 0 } });
  console.log('matched:', result.matchedCount, 'modified:', result.modifiedCount);

  // Verify
  const withDisc = await col.countDocuments({ discountPrice: { $gt: 0 } });
  console.log('products with discountPrice > 0 after update:', withDisc);

  process.exit(0);
}).catch(e => { console.error(e.message); process.exit(1); });
