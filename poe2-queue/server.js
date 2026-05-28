const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static('public'));

const cars = {
  car1: {
    name: '一號車',
    password: 'poe2',
    onboard: [],
    queue: []
  },
  car2: {
    name: '二號車',
    password: 'poe2',
    onboard: [],
    queue: []
  },
  car3: {
    name: '三號車',
    password: 'poe2',
    onboard: [],
    queue: []
  }
};

const cancelTokens = {};

function generateToken() {
  return crypto.randomBytes(6).toString('hex');
}

function fillOnboard(carId) {
  const car = cars[carId];
  while (car.onboard.length < 5 && car.queue.length > 0) {
    const moved = car.queue.shift();
    car.onboard.push(moved);
  }
}

function getCarsState() {
  const state = {};
  for (const [id, car] of Object.entries(cars)) {
    state[id] = {
      name: car.name,
      onboard: [...car.onboard],
      queue: [...car.queue]
    };
  }
  return state;
}

function removePassenger(carId, name) {
  const car = cars[carId];
  const onboardIdx = car.onboard.indexOf(name);
  if (onboardIdx !== -1) {
    car.onboard.splice(onboardIdx, 1);
    return { type: 'onboard', index: onboardIdx, name };
  }
  const queueIdx = car.queue.indexOf(name);
  if (queueIdx !== -1) {
    car.queue.splice(queueIdx, 1);
    return { type: 'queue', index: queueIdx, name };
  }
  return null;
}

io.on('connection', (socket) => {
  console.log('用戶端連線:', socket.id);
  socket.emit('state', getCarsState());

  socket.on('join', ({ carId, name }) => {
    if (!cars[carId]) return;
    const car = cars[carId];
    if (car.onboard.includes(name) || car.queue.includes(name)) {
      socket.emit('error', '你已在該車隊列中，請勿重複加入');
      return;
    }
    if (car.onboard.length < 5) {
      car.onboard.push(name);
    } else {
      car.queue.push(name);
    }
    const token = generateToken();
    cancelTokens[token] = { carId, name };
    socket.emit('joined', { carId, name, token });
    io.emit('state', getCarsState());
  });

  socket.on('cancel', ({ token }) => {
    const record = cancelTokens[token];
    if (!record) {
      socket.emit('error', '取消令牌無效');
      return;
    }
    const { carId, name } = record;
    const removed = removePassenger(carId, name);
    if (removed) {
      delete cancelTokens[token];
      fillOnboard(carId);
      io.emit('state', getCarsState());
    }
  });

  socket.on('complete', ({ carId, password }) => {
    const car = cars[carId];
    if (!car || password !== car.password) {
      socket.emit('error', '接頭暗號錯誤');
      return;
    }
    for (const name of car.onboard) {
      for (const [t, r] of Object.entries(cancelTokens)) {
        if (r.carId === carId && r.name === name) {
          delete cancelTokens[t];
          break;
        }
      }
    }
    car.onboard = [];
    fillOnboard(carId);
    io.emit('state', getCarsState());
  });

  socket.on('kick', ({ carId, name, password }) => {
    const car = cars[carId];
    if (!car || password !== car.password) {
      socket.emit('error', '接頭暗號錯誤');
      return;
    }
    const removed = removePassenger(carId, name);
    if (removed) {
      for (const [t, r] of Object.entries(cancelTokens)) {
        if (r.carId === carId && r.name === name) {
          delete cancelTokens[t];
          break;
        }
      }
      fillOnboard(carId);
      io.emit('state', getCarsState());
    }
  });

  socket.on('changePassword', ({ carId, oldPassword, newPassword }) => {
    const car = cars[carId];
    if (!car || oldPassword !== car.password) {
      socket.emit('error', '原暗號錯誤');
      return;
    }
    car.password = newPassword;
    socket.emit('passwordChanged', { carId, message: '暗號修改成功' });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`服務運行在連接埠 ${PORT}`);
});