const express = require('express');
const helmet = require('helmet');
const path = require('node:path');
const db = require('./database');
const createLocationRouter = require('./locations');
const createItemRouter = require('./items');
const createAuthRouter = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
  strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false
}));

app.use('/api', (req, res, next) => {
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    req.get('X-StorageMap-Request') !== '1'
  ) {
    return res.status(403).json({
      error: 'Invalid or missing CSRF protection header'
    });
  }

  next();
});

app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => {
  res.json({ message: 'StorageMap API is running' });
});

app.use('/api/locations', createLocationRouter(db));
app.use('/api/items', createItemRouter(db));
app.use('/api/auth', createAuthRouter(db));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

if (process.env.NODE_ENV === 'production') {
  const buildPath = path.join(__dirname, '..', 'build');

  app.use(express.static(buildPath));

  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(buildPath, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.json({ message: 'StorageMap API is running' });
  });
}

app.use('/api', (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  switch (error.type) {
    case 'entity.parse.failed':
      return res.status(400).json({
        error: 'Invalid JSON request body'
      });

    case 'request.size.invalid':
      return res.status(400).json({
        error: 'Invalid request body'
      });

    case 'entity.too.large':
      return res.status(413).json({
        error: 'Request body too large'
      });

    case 'charset.unsupported':
    case 'encoding.unsupported':
      return res.status(415).json({
        error: 'Unsupported request body encoding'
      });

    default:
      console.error('Unexpected API error');

      return res.status(500).json({
        error: 'Internal server error'
      });
  }
});

// Export the app for testing without opening a listening port.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`StorageMap backend running on port ${PORT}`);
  });
}

module.exports = app;
