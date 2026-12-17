// Найпростіший сервер на Express: роздає статичні файли застосунку та віддає демо-записи настрою у форматі JSON
const express = require('express');
const path = require('path');

// Локальні демо-записи настрою для першого запуску (id, date, mood, note)
const moodEntries = require('./data/mood-entries.json');

const app = express();
const PORT = 3000;

// Тека клієнтської частини застосунку (на рівень вище за server/)
const CLIENT_DIR = path.join(__dirname, '..');

// Статичні файли: головна сторінка, стилі та скрипти.
// Застосунок і API працюють на одному порту (один origin), тому налаштування CORS не потрібне.
app.get('/', (req, res) => {
    res.sendFile(path.join(CLIENT_DIR, 'index.html'));
});
app.use('/css', express.static(path.join(CLIENT_DIR, 'css')));
app.use('/js', express.static(path.join(CLIENT_DIR, 'js')));

// GET /api/mood-entries - усі демо-записи;
// GET /api/mood-entries?limit=N - останні N записів
app.get('/api/mood-entries', (req, res) => {
    const { limit } = req.query;

    if (limit === undefined) {
        res.json(moodEntries);
        return;
    }

    const count = Number(limit);
    if (!Number.isInteger(count) || count < 1) {
        res.status(400).json({ error: 'Параметр limit має бути додатним цілим числом' });
        return;
    }

    res.json(moodEntries.slice(-count));
});

// Будь-який інший шлях: код 404 та JSON-повідомлення
app.use((req, res) => {
    res.status(404).json({ error: 'Не знайдено' });
});

app.listen(PORT, () => console.log(`Сервер запущено на http://localhost:${PORT}`));
