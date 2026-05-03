require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./config/db');

const authRoutes = require('./routes/auth');
const offersRoutes = require('./routes/offers');
const auditRoutes = require('./routes/audit');
const statsRoutes = require('./routes/stats');
const lookupsRoutes = require('./routes/lookups');
const oracleRoutes = require('./routes/oracle');
const createCrudRouter = require('./routes/crud');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', db: 'disconnected' });
  }
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/offers', offersRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/lookups', lookupsRoutes);
app.use('/api/oracle', oracleRoutes);

// CRUD routes for reference tables
app.use('/api/hardware', createCrudRouter('hardware', {
  searchColumns: ['name'],
  defaultSort: 'name',
}));

app.use('/api/avp-rules', createCrudRouter('avp_rules', {
  searchColumns: ['field_name', 'sql_condition'],
  defaultSort: 'id',
}));

app.use('/api/vas-data', createCrudRouter('vas_data', {
  searchColumns: ['name', 'vas_type'],
  defaultSort: 'id',
}));

app.use('/api/vas-offers', createCrudRouter('vas_offers', {
  searchColumns: ['vas_name', 'avp_offer', 'adv_action'],
  defaultSort: 'vas_id',
}));

app.use('/api/vas-list', createCrudRouter('vas_list', {
  searchColumns: ['vas_name', 'vas_type_name', 'service_name'],
  defaultSort: 'id',
}));

app.use('/api/multioffers', createCrudRouter('multioffers', {
  searchColumns: ['offer_name'],
  defaultSort: 'id',
}));

app.use('/api/restrictions', createCrudRouter('offer_restrictions', {
  searchColumns: ['product_name', 'offer_name', 'restrictions', 'offer_conditions'],
  defaultSort: 'id',
}));

app.use('/api/product-offer', createCrudRouter('product_offer', {
  searchColumns: ['product_code', 'offer_code'],
  defaultSort: 'id',
}));

app.use('/api/product-channel', createCrudRouter('product_channel', {
  searchColumns: ['product_code'],
  defaultSort: 'id',
}));

app.use('/api/contact-policy', createCrudRouter('contact_policy', {
  searchColumns: ['pp', 'category', 'products_list'],
  defaultSort: 'id',
}));

app.use('/api/contact-policy-channels', createCrudRouter('contact_policy_channels', {
  searchColumns: ['channel_code'],
  defaultSort: 'id',
}));

app.use('/api/packet-changes', createCrudRouter('packet_changes', {
  searchColumns: ['economic_offer'],
  defaultSort: 'id',
}));

app.use('/api/offers-external', createCrudRouter('offers_external', {
  searchColumns: ['product_code', 'offer_name', 'economic_offer'],
  defaultSort: 'economic_id',
}));

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`NBA Offers API running on port ${PORT}`);
});
