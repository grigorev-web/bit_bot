import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import './Backtester.css';

const Backtester = () => {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTimestamp, setCurrentTimestamp] = useState('');
  const [balance, setBalance] = useState(100);
  const [trades, setTrades] = useState([]);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  
  // Параметры бэктеста
  const [params, setParams] = useState({
    startDate: '2023-01-01',
    endDate: '2026-01-01',
    budget: 100,
    stopLoss: 5,
    takeProfit: 10,
    strategy: 'random'
  });

  const tradesEndRef = useRef(null);

  useEffect(() => {
    const newSocket = io('http://localhost:8001');
    setSocket(newSocket);

    newSocket.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to server');
    });

    newSocket.on('disconnect', () => {
      setIsConnected(false);
      setIsRunning(false);
    });

    newSocket.on('backtest:start', (data) => {
      setIsRunning(true);
      setProgress(0);
      setTrades([]);
      setResults(null);
      setError('');
      console.log('Backtest started:', data);
    });

    newSocket.on('backtest:progress', (data) => {
      setProgress(data.progress);
      setCurrentTimestamp(data.currentTimestamp);
      setBalance(data.balance);
      console.log('Progress:', data.progress + '%');
    });

    newSocket.on('backtest:trade', (data) => {
      setTrades(prev => [...prev, data]);
    });

    newSocket.on('backtest:complete', (data) => {
      setIsRunning(false);
      setResults(data.results);
      console.log('Backtest completed:', data.results);
    });

    newSocket.on('backtest:error', (data) => {
      setIsRunning(false);
      setError(data.error);
      console.error('Backtest error:', data.error);
    });

    newSocket.on('backtest:stopped', () => {
      setIsRunning(false);
      console.log('Backtest stopped');
    });

    return () => newSocket.close();
  }, []);

  useEffect(() => {
    tradesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [trades]);

  const startBacktest = () => {
    if (!socket || !isConnected) return;
    
    setError('');
    socket.emit('backtest:start', params);
  };

  const stopBacktest = () => {
    if (!socket) return;
    socket.emit('backtest:stop');
  };

  const handleParamChange = (field, value) => {
    setParams(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const formatTrade = (trade, index) => {
    const profit = trade.profit || 0;
    const profitClass = profit > 0 ? 'profit-positive' : profit < 0 ? 'profit-negative' : '';
    
    return (
      <div key={index} className="trade-item">
        <span className="trade-type">{trade.type}</span>
        <span className="trade-price">${trade.price?.toFixed(2)}</span>
        <span className="trade-time">{new Date(trade.time).toLocaleTimeString()}</span>
        {trade.profit !== undefined && (
          <span className={`trade-profit ${profitClass}`}>
            {profit > 0 ? '+' : ''}{profit.toFixed(2)}$
          </span>
        )}
        {trade.reason && (
          <span className="trade-reason">{trade.reason}</span>
        )}
        <span className="trade-balance">Баланс: ${trade.balance?.toFixed(2)}</span>
      </div>
    );
  };

  return (
    <div className="backtester">
      <h2>Бэктестер торговых стратегий</h2>
      
      <div className="connection-status">
        <span className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}></span>
        {isConnected ? 'Подключено к серверу' : 'Отключено от сервера'}
      </div>

      {error && (
        <div className="error-message">
          Ошибка: {error}
        </div>
      )}

      <div className="backtester-controls">
        <div className="params-grid">
          <div className="param-group">
            <label>Начальная дата:</label>
            <input
              type="date"
              value={params.startDate}
              onChange={(e) => handleParamChange('startDate', e.target.value)}
              disabled={isRunning}
            />
          </div>
          
          <div className="param-group">
            <label>Конечная дата:</label>
            <input
              type="date"
              value={params.endDate}
              onChange={(e) => handleParamChange('endDate', e.target.value)}
              disabled={isRunning}
            />
          </div>
          
          <div className="param-group">
            <label>Бюджет ($):</label>
            <input
              type="number"
              value={params.budget}
              onChange={(e) => handleParamChange('budget', parseFloat(e.target.value))}
              min="1"
              disabled={isRunning}
            />
          </div>
          
          <div className="param-group">
            <label>Stop Loss (%):</label>
            <input
              type="number"
              value={params.stopLoss}
              onChange={(e) => handleParamChange('stopLoss', parseFloat(e.target.value))}
              min="0.1"
              step="0.1"
              disabled={isRunning}
            />
          </div>
          
          <div className="param-group">
            <label>Take Profit (%):</label>
            <input
              type="number"
              value={params.takeProfit}
              onChange={(e) => handleParamChange('takeProfit', parseFloat(e.target.value))}
              min="0.1"
              step="0.1"
              disabled={isRunning}
            />
          </div>
          
          <div className="param-group">
            <label>Стратегия:</label>
            <select
              value={params.strategy}
              onChange={(e) => handleParamChange('strategy', e.target.value)}
              disabled={isRunning}
            >
              <option value="random">Рандомная</option>
            </select>
          </div>
        </div>

        <div className="control-buttons">
          <button
            onClick={startBacktest}
            disabled={!isConnected || isRunning}
            className="btn-start"
          >
            {isRunning ? 'Запущен...' : 'Запустить бэктест'}
          </button>
          
          <button
            onClick={stopBacktest}
            disabled={!isRunning}
            className="btn-stop"
          >
            Остановить
          </button>
        </div>
      </div>

      {isRunning && (
        <div className="progress-section">
          <div className="progress-bar">
            <div 
              className="progress-fill" 
              style={{ width: `${progress}%` }}
            ></div>
          </div>
          <div className="progress-info">
            <span>Прогресс: {progress}%</span>
            <span>Текущее время: {currentTimestamp}</span>
            <span>Баланс: ${balance.toFixed(2)}</span>
            <span>Сделок: {trades.length}</span>
          </div>
        </div>
      )}

      <div className="results-section">
        <div className="trades-container">
          <h3>Сделки в реальном времени</h3>
          <div className="trades-list">
            {trades.length === 0 ? (
              <div className="no-trades">Нет сделок</div>
            ) : (
              trades.map(formatTrade)
            )}
            <div ref={tradesEndRef} />
          </div>
        </div>

        {results && (
          <div className="final-results">
            <h3>Результаты бэктеста</h3>
            <div className="results-grid">
              <div className="result-item">
                <label>Начальный баланс:</label>
                <span>${results.initialBalance}</span>
              </div>
              <div className="result-item">
                <label>Финальный баланс:</label>
                <span>${results.finalBalance}</span>
              </div>
              <div className="result-item">
                <label>Общая прибыль:</label>
                <span className={results.totalProfit > 0 ? 'profit-positive' : 'profit-negative'}>
                  ${results.totalProfit}
                </span>
              </div>
              <div className="result-item">
                <label>ROI:</label>
                <span className={results.roi > 0 ? 'profit-positive' : 'profit-negative'}>
                  {results.roi}%
                </span>
              </div>
              <div className="result-item">
                <label>Всего сделок:</label>
                <span>{results.totalTrades}</span>
              </div>
              <div className="result-item">
                <label>Выигрышных:</label>
                <span>{results.winningTrades}</span>
              </div>
              <div className="result-item">
                <label>Проигрышных:</label>
                <span>{results.losingTrades}</span>
              </div>
              <div className="result-item">
                <label>Win Rate:</label>
                <span>{results.winRate}%</span>
              </div>
              <div className="result-item">
                <label>Длительность:</label>
                <span>{results.duration}сек</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Backtester;
