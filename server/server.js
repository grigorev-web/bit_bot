const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { Sequelize, DataTypes } = require('sequelize');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "http://localhost:3001",
    methods: ["GET", "POST"]
  }
});

const PORT = 8001;

// Middleware
app.use(cors());
app.use(express.json());

// SQLite Database setup
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: './bitcoin_data.db'
});

// Define PriceData model
const PriceData = sequelize.define('PriceData', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  timestamp: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  open: {
    type: DataTypes.REAL,
    allowNull: false
  },
  high: {
    type: DataTypes.REAL,
    allowNull: false
  },
  low: {
    type: DataTypes.REAL,
    allowNull: false
  },
  close: {
    type: DataTypes.REAL,
    allowNull: false
  },
  volume: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  }
}, {
  tableName: 'price_data',
  timestamps: false
});

// Test connection
sequelize.authenticate()
  .then(() => {
    console.log('Database connection has been established successfully.');
  })
  .catch(err => {
    console.error('Unable to connect to the database:', err);
  });

// Basic API routes
app.get('/', (req, res) => {
  res.json({ message: 'Crypto Trading Bot API is running' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Get latest Bitcoin price
app.get('/api/btc/latest', async (req, res) => {
  try {
    const latestPrice = await PriceData.findOne({
      order: [['timestamp', 'DESC']]
    });
    res.json(latestPrice);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Bitcoin price history
app.get('/api/btc/history', async (req, res) => {
  try {
    const { limit = 100, offset = 0 } = req.query;
    const prices = await PriceData.findAll({
      order: [['timestamp', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });
    res.json(prices);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Bitcoin price by date range
app.get('/api/btc/range', async (req, res) => {
  try {
    const { start, end, limit = 1000 } = req.query;
    const prices = await PriceData.findAll({
      where: {
        timestamp: {
          [Sequelize.Op.between]: [start, end]
        }
      },
      order: [['timestamp', 'ASC']],
      limit: parseInt(limit)
    });
    res.json(prices);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// WebSocket connection
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Start server
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
