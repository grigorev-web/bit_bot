const { Sequelize } = require('sequelize');

class Backtester {
    constructor(io) {
        this.io = io;
        this.isRunning = false;
        this.currentBacktest = null;
    }

    async startBacktest(params, socketId) {
        const {
            startDate = '2023-01-01',
            endDate = '2026-01-01',
            budget = 100,
            stopLoss = 5,
            takeProfit = 10,
            strategy = 'random'
        } = params;

        this.isRunning = true;
        this.currentBacktest = {
            id: Date.now(),
            socketId,
            params,
            startTime: new Date(),
            balance: budget,
            initialBalance: budget,
            trades: [],
            currentPosition: null,
            totalProgress: 0
        };

        // Отправляем событие начала
        this.io.to(socketId).emit('backtest:start', {
            id: this.currentBacktest.id,
            params,
            message: 'Бэктест начат'
        });

        try {
            // Загружаем данные за период
            const priceData = await this.loadPriceData(startDate, endDate);
            
            if (priceData.length === 0) {
                throw new Error('Нет данных за указанный период');
            }

            // Запускаем бэктест
            await this.runBacktest(priceData);

            // Отправляем результаты
            this.io.to(socketId).emit('backtest:complete', {
                id: this.currentBacktest.id,
                results: this.getResults()
            });

        } catch (error) {
            this.io.to(socketId).emit('backtest:error', {
                id: this.currentBacktest.id,
                error: error.message
            });
        } finally {
            this.isRunning = false;
            this.currentBacktest = null;
        }
    }

    async loadPriceData(startDate, endDate) {
        const { sequelize, PriceData } = require('./server.js');
        
        const results = await PriceData.findAll({
            where: {
                timestamp: {
                    [sequelize.Sequelize.Op.between]: [startDate, endDate]
                }
            },
            order: [['timestamp', 'ASC']]
        });

        return results.map(item => item.get({ plain: true }));
    }

    async runBacktest(priceData) {
        const trades = this.currentBacktest.trades;
        const batchSize = 15000; // Обрабатываем пакетами для прогресса
        let processed = 0;

        for (let i = 0; i < priceData.length; i += batchSize) {
            if (!this.isRunning) break;

            const batch = priceData.slice(i, Math.min(i + batchSize, priceData.length));
            
            for (const candle of batch) {
                await this.processCandle(candle);
            }

            processed += batch.length;
            const progress = (processed / priceData.length) * 100;

            // Отправляем прогресс
            this.io.to(this.currentBacktest.socketId).emit('backtest:progress', {
                id: this.currentBacktest.id,
                progress: Math.round(progress),
                currentTimestamp: batch[batch.length - 1].timestamp,
                balance: this.currentBacktest.balance,
                trades: trades.length
            });

            // Небольшая задержка для визуализации
            await new Promise(resolve => setTimeout(resolve, 10));
        }
    }

    async processCandle(candle) {
        const strategy = this.getStrategy('random');
        const signal = await strategy.execute(candle, this.currentBacktest);

        if (signal.action && this.currentBacktest.currentPosition) {
            // Проверяем stop loss / take profit
            await this.checkStopLossTakeProfit(candle);
        }

        if (signal.action === 'BUY' && !this.currentBacktest.currentPosition) {
            await this.openPosition(candle, signal);
        } else if (signal.action === 'SELL' && this.currentBacktest.currentPosition) {
            await this.closePosition(candle);
        }
    }

    async openPosition(candle, signal) {
        const position = {
            entryPrice: parseFloat(candle.close),
            entryTime: candle.timestamp,
            size: this.currentBacktest.balance * 0.95, // 95% от баланса
            stopLoss: parseFloat(candle.close) * (1 - this.currentBacktest.params.stopLoss / 100),
            takeProfit: parseFloat(candle.close) * (1 + this.currentBacktest.params.takeProfit / 100)
        };

        this.currentBacktest.currentPosition = position;

        this.io.to(this.currentBacktest.socketId).emit('backtest:trade', {
            type: 'BUY',
            price: position.entryPrice,
            time: position.entryTime,
            size: position.size,
            balance: this.currentBacktest.balance
        });
    }

    async closePosition(candle, reason = 'signal') {
        if (!this.currentBacktest.currentPosition) return;

        const position = this.currentBacktest.currentPosition;
        const exitPrice = parseFloat(candle.close);
        
        // Расчет прибыли с комиссией Bybit (0.1%)
        const fee = position.size * 0.001;
        const profit = (exitPrice - position.entryPrice) * (position.size / position.entryPrice) - fee * 2;
        
        const trade = {
            entryPrice: position.entryPrice,
            exitPrice: exitPrice,
            entryTime: position.entryTime,
            exitTime: candle.timestamp,
            size: position.size,
            profit: profit,
            reason: reason
        };

        this.currentBacktest.trades.push(trade);
        this.currentBacktest.balance += profit;
        this.currentBacktest.currentPosition = null;

        this.io.to(this.currentBacktest.socketId).emit('backtest:trade', {
            type: 'SELL',
            price: exitPrice,
            time: candle.timestamp,
            profit: profit,
            balance: this.currentBacktest.balance,
            reason: reason
        });
    }

    async checkStopLossTakeProfit(candle) {
        if (!this.currentBacktest.currentPosition) return;

        const price = parseFloat(candle.close);
        const position = this.currentBacktest.currentPosition;

        if (price <= position.stopLoss) {
            await this.closePosition(candle, 'stop_loss');
        } else if (price >= position.takeProfit) {
            await this.closePosition(candle, 'take_profit');
        }
    }

    getStrategy(type) {
        return new RandomStrategy();
    }

    getResults() {
        const trades = this.currentBacktest.trades;
        const endTime = new Date();
        const duration = (endTime - this.currentBacktest.startTime) / 1000;

        const winningTrades = trades.filter(t => t.profit > 0);
        const losingTrades = trades.filter(t => t.profit < 0);
        const totalProfit = trades.reduce((sum, t) => sum + t.profit, 0);
        const roi = ((this.currentBacktest.balance - this.currentBacktest.initialBalance) / this.currentBacktest.initialBalance) * 100;

        return {
            duration: Math.round(duration),
            totalTrades: trades.length,
            winningTrades: winningTrades.length,
            losingTrades: losingTrades.length,
            winRate: trades.length > 0 ? Math.round((winningTrades.length / trades.length) * 100) : 0,
            totalProfit: Math.round(totalProfit * 100) / 100,
            roi: Math.round(roi * 100) / 100,
            initialBalance: this.currentBacktest.initialBalance,
            finalBalance: Math.round(this.currentBacktest.balance * 100) / 100,
            trades: trades
        };
    }

    stop() {
        this.isRunning = false;
        if (this.currentBacktest) {
            this.io.to(this.currentBacktest.socketId).emit('backtest:stopped', {
                id: this.currentBacktest.id
            });
        }
    }
}

class RandomStrategy {
    async execute(candle, backtestState) {
        // Рандомная стратегия - 1% шанс на покупку, 1% на продажу
        const random = Math.random();
        
        if (random < 0.001) {
            return { action: 'BUY' };
        } else if (random < 0.002 && backtestState.currentPosition) {
            return { action: 'SELL' };
        }
        
        return { action: 'HOLD' };
    }
}

module.exports = Backtester;
