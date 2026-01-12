import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { useState, useEffect } from 'react';
import io from 'socket.io-client';
import Backtester from './components/Backtester';
import './App.css';

const socket = io('http://localhost:8001');

function Home() {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    socket.on('connect', () => {
      setConnected(true);
      console.log('Connected to server');
    });

    socket.on('disconnect', () => {
      setConnected(false);
      console.log('Disconnected from server');
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
    };
  }, []);

  return (
    <div className="home">
      <h1>Crypto Trading Bot</h1>
      <p>Добро пожаловать в торгового бота для криптовалют!</p>
      <p className={connected ? 'status-connected' : 'status-disconnected'}>
        Статус подключения: {connected ? 'Подключено' : 'Отключено'}
      </p>
      
      <div className="navigation">
        <a href="/backtester" className="nav-link">
          Перейти к бэктестеру
        </a>
      </div>
    </div>
  );
}

function BacktesterPage() {
  return <Backtester />;
}

function App() {
  return (
    <Router>
      <div className="App">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/backtester" element={<BacktesterPage />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
