/* ============================================================
   FitPulse — Fitness Tracker App
   SQL-powered (sql.js / SQLite in browser) + Chart.js
   ============================================================ */

let db = null;
let charts = {};

// ==================== INITIALIZATION ====================

async function initApp() {
    try {
        await initDatabase();
        initNavigation();
        initForms();
        setDefaultDates();
        refreshAll();
        showToast('FitPulse loaded successfully!', 'success');
    } catch (err) {
        console.error('Init error:', err);
        showToast('Error initializing app: ' + err.message, 'error');
    }
}

async function initDatabase() {
    const SQL = await initSqlJs({
        locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.8.0/${file}`
    });

    // Try to restore from localStorage
    const savedDb = localStorage.getItem('fitpulse_db');
    if (savedDb) {
        const buf = Uint8Array.from(atob(savedDb), c => c.charCodeAt(0));
        db = new SQL.Database(buf);
    } else {
        db = new SQL.Database();
    }

    // Create tables (IF NOT EXISTS)
    db.run(`
        CREATE TABLE IF NOT EXISTS diet_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            goal TEXT,
            target_calories INTEGER,
            protein REAL DEFAULT 0,
            carbs REAL DEFAULT 0,
            fats REAL DEFAULT 0,
            meals TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    `);
    db.run(`
        CREATE TABLE IF NOT EXISTS workout_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            type TEXT,
            duration INTEGER,
            difficulty TEXT,
            exercises TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    `);
    db.run(`
        CREATE TABLE IF NOT EXISTS calorie_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            log_date TEXT NOT NULL,
            meal_type TEXT,
            food_name TEXT NOT NULL,
            calories INTEGER NOT NULL,
            protein REAL DEFAULT 0,
            carbs REAL DEFAULT 0,
            fat REAL DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    `);
    db.run(`
        CREATE TABLE IF NOT EXISTS bmi_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            record_date TEXT NOT NULL,
            weight REAL NOT NULL,
            height REAL NOT NULL,
            bmi REAL NOT NULL,
            category TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    `);

    saveDatabase();
}

function saveDatabase() {
    const data = db.export();
    const buffer = new Uint8Array(data);
    let binary = '';
    for (let i = 0; i < buffer.byteLength; i++) {
        binary += String.fromCharCode(buffer[i]);
    }
    localStorage.setItem('fitpulse_db', btoa(binary));
}

// ==================== NAVIGATION ====================

function initNavigation() {
    const links = document.querySelectorAll('.nav-link');
    links.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const page = link.dataset.page;
            navigateTo(page);
        });
    });

    // Mobile menu
    const mobileBtn = document.getElementById('mobileMenuBtn');
    const sidebar = document.getElementById('sidebar');
    mobileBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
    });

    // Close sidebar on page navigate (mobile)
    document.getElementById('mainContent').addEventListener('click', () => {
        sidebar.classList.remove('open');
    });
}

function navigateTo(page) {
    // Update nav links
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    document.querySelector(`[data-page="${page}"]`).classList.add('active');

    // Update pages
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const pageEl = document.getElementById(`page-${page}`);
    pageEl.classList.remove('active');
    // Force reflow for animation
    void pageEl.offsetWidth;
    pageEl.classList.add('active');

    // Refresh data for the page
    switch (page) {
        case 'dashboard': refreshDashboard(); break;
        case 'diet': renderDietPlans(); break;
        case 'workout': renderWorkoutPlans(); break;
        case 'calories': refreshCalories(); break;
        case 'bmi': renderBmiHistory(); break;
        case 'progress': refreshProgressCharts(); break;
    }
}

// ==================== DATE HELPERS ====================

function setDefaultDates() {
    const today = new Date().toISOString().split('T')[0];
    const calDate = document.getElementById('calDate');
    const bmiDate = document.getElementById('bmiDate');
    if (calDate) calDate.value = today;
    if (bmiDate) bmiDate.value = today;
}

function getTodayStr() {
    return new Date().toISOString().split('T')[0];
}

// ==================== FORMS ====================

function initForms() {
    // Diet Plan form
    document.getElementById('dietForm').addEventListener('submit', (e) => {
        e.preventDefault();
        createDietPlan();
    });

    // Workout Plan form
    document.getElementById('workoutForm').addEventListener('submit', (e) => {
        e.preventDefault();
        createWorkoutPlan();
    });

    // Calorie Log form
    document.getElementById('calorieForm').addEventListener('submit', (e) => {
        e.preventDefault();
        logCalorie();
    });

    // BMI form
    document.getElementById('bmiForm').addEventListener('submit', (e) => {
        e.preventDefault();
        calculateBmi();
    });
}

// ==================== DIET PLANS ====================

function createDietPlan() {
    const name = document.getElementById('dietName').value.trim();
    const goal = document.getElementById('dietGoal').value;
    const calories = parseInt(document.getElementById('dietCalories').value) || 0;
    const protein = parseFloat(document.getElementById('dietProtein').value) || 0;
    const carbs = parseFloat(document.getElementById('dietCarbs').value) || 0;
    const fats = parseFloat(document.getElementById('dietFats').value) || 0;
    const meals = document.getElementById('dietMeals').value.trim();

    if (!name) return showToast('Please enter a plan name', 'error');

    db.run(
        `INSERT INTO diet_plans (name, goal, target_calories, protein, carbs, fats, meals) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, goal, calories, protein, carbs, fats, meals]
    );
    saveDatabase();

    document.getElementById('dietForm').reset();
    renderDietPlans();
    showToast(`Diet plan "${name}" created!`, 'success');
}

function deleteDietPlan(id) {
    if (!confirm('Delete this diet plan?')) return;
    db.run('DELETE FROM diet_plans WHERE id = ?', [id]);
    saveDatabase();
    renderDietPlans();
    showToast('Diet plan deleted', 'info');
}

function renderDietPlans() {
    const container = document.getElementById('dietPlansList');
    const results = db.exec('SELECT * FROM diet_plans ORDER BY created_at DESC');

    if (!results.length || !results[0].values.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">🥗</span>
                <p>No diet plans yet. Create your first one above!</p>
            </div>`;
        return;
    }

    const rows = results[0].values;
    container.innerHTML = rows.map(r => {
        const [id, name, goal, calories, protein, carbs, fats, meals] = r;
        return `
            <div class="plan-card">
                <div class="plan-card-header">
                    <h3 class="plan-card-title">${escHtml(name)}</h3>
                    <span class="plan-card-badge">${escHtml(goal || 'General')}</span>
                </div>
                <div class="plan-card-meta">
                    <span class="plan-meta-item">🔥 <strong>${calories}</strong> cal/day</span>
                    <span class="plan-meta-item">🥩 <strong>${protein}g</strong> protein</span>
                    <span class="plan-meta-item">🍞 <strong>${carbs}g</strong> carbs</span>
                    <span class="plan-meta-item">🧈 <strong>${fats}g</strong> fat</span>
                </div>
                ${meals ? `<div class="plan-card-body">${escHtml(meals)}</div>` : ''}
                <div class="plan-card-footer">
                    <button class="btn btn-danger" onclick="deleteDietPlan(${id})">
                        🗑️ Delete
                    </button>
                </div>
            </div>`;
    }).join('');
}

// ==================== WORKOUT PLANS ====================

function createWorkoutPlan() {
    const name = document.getElementById('workoutName').value.trim();
    const type = document.getElementById('workoutType').value;
    const duration = parseInt(document.getElementById('workoutDuration').value) || 0;
    const difficulty = document.getElementById('workoutDifficulty').value;
    const exercises = document.getElementById('workoutExercises').value.trim();

    if (!name) return showToast('Please enter a plan name', 'error');

    db.run(
        `INSERT INTO workout_plans (name, type, duration, difficulty, exercises) VALUES (?, ?, ?, ?, ?)`,
        [name, type, duration, difficulty, exercises]
    );
    saveDatabase();

    document.getElementById('workoutForm').reset();
    renderWorkoutPlans();
    showToast(`Workout plan "${name}" created!`, 'success');
}

function deleteWorkoutPlan(id) {
    if (!confirm('Delete this workout plan?')) return;
    db.run('DELETE FROM workout_plans WHERE id = ?', [id]);
    saveDatabase();
    renderWorkoutPlans();
    showToast('Workout plan deleted', 'info');
}

function renderWorkoutPlans() {
    const container = document.getElementById('workoutPlansList');
    const results = db.exec('SELECT * FROM workout_plans ORDER BY created_at DESC');

    if (!results.length || !results[0].values.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">🏋️</span>
                <p>No workout plans yet. Create your first one above!</p>
            </div>`;
        return;
    }

    const rows = results[0].values;
    container.innerHTML = rows.map(r => {
        const [id, name, type, duration, difficulty, exercises] = r;
        const badgeClass = `type-${(type || '').toLowerCase()}`;
        return `
            <div class="plan-card">
                <div class="plan-card-header">
                    <h3 class="plan-card-title">${escHtml(name)}</h3>
                    <span class="plan-card-badge ${badgeClass}">${escHtml(type || 'General')}</span>
                </div>
                <div class="plan-card-meta">
                    <span class="plan-meta-item">⏱️ <strong>${duration}</strong> min</span>
                    <span class="plan-meta-item">📊 <strong>${escHtml(difficulty || 'N/A')}</strong></span>
                </div>
                ${exercises ? `<div class="plan-card-body">${escHtml(exercises)}</div>` : ''}
                <div class="plan-card-footer">
                    <button class="btn btn-danger" onclick="deleteWorkoutPlan(${id})">
                        🗑️ Delete
                    </button>
                </div>
            </div>`;
    }).join('');
}

// ==================== CALORIE TRACKER ====================

function logCalorie() {
    const date = document.getElementById('calDate').value;
    const mealType = document.getElementById('calMealType').value;
    const foodName = document.getElementById('calFoodName').value.trim();
    const calories = parseInt(document.getElementById('calAmount').value) || 0;
    const protein = parseFloat(document.getElementById('calProtein').value) || 0;
    const carbs = parseFloat(document.getElementById('calCarbs').value) || 0;
    const fat = parseFloat(document.getElementById('calFat').value) || 0;

    if (!foodName) return showToast('Please enter a food name', 'error');
    if (!date) return showToast('Please select a date', 'error');

    db.run(
        `INSERT INTO calorie_log (log_date, meal_type, food_name, calories, protein, carbs, fat) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [date, mealType, foodName, calories, protein, carbs, fat]
    );
    saveDatabase();

    // Reset only food fields, keep date & meal
    document.getElementById('calFoodName').value = '';
    document.getElementById('calAmount').value = '';
    document.getElementById('calProtein').value = '';
    document.getElementById('calCarbs').value = '';
    document.getElementById('calFat').value = '';

    refreshCalories();
    showToast(`Logged ${calories} cal for ${foodName}`, 'success');
}

function deleteCalorieEntry(id) {
    db.run('DELETE FROM calorie_log WHERE id = ?', [id]);
    saveDatabase();
    refreshCalories();
    showToast('Entry deleted', 'info');
}

function refreshCalories() {
    renderCalorieTable();
    updateCalorieSummary();
}

function renderCalorieTable() {
    const tbody = document.getElementById('calorieTableBody');
    const results = db.exec('SELECT * FROM calorie_log ORDER BY log_date DESC, created_at DESC LIMIT 50');

    if (!results.length || !results[0].values.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:32px;">No entries yet</td></tr>';
        return;
    }

    tbody.innerHTML = results[0].values.map(r => {
        const [id, date, meal, food, cal, prot, carb, fat] = r;
        return `<tr>
            <td>${date}</td>
            <td>${escHtml(meal || '')}</td>
            <td>${escHtml(food)}</td>
            <td><strong>${cal}</strong></td>
            <td>${prot}g</td>
            <td>${carb}g</td>
            <td>${fat}g</td>
            <td><button class="btn btn-danger" style="padding:6px 12px;font-size:12px" onclick="deleteCalorieEntry(${id})">🗑️</button></td>
        </tr>`;
    }).join('');
}

function updateCalorieSummary() {
    const today = getTodayStr();
    const results = db.exec(
        `SELECT COALESCE(SUM(calories),0), COALESCE(SUM(protein),0), COALESCE(SUM(carbs),0), COALESCE(SUM(fat),0) FROM calorie_log WHERE log_date = ?`,
        [today]
    );

    if (results.length && results[0].values.length) {
        const [cal, prot, carb, fat] = results[0].values[0];
        document.getElementById('cal-today-total').textContent = cal;
        document.getElementById('cal-today-protein').textContent = prot + 'g';
        document.getElementById('cal-today-carbs').textContent = carb + 'g';
        document.getElementById('cal-today-fat').textContent = fat + 'g';
    }
}

// ==================== BMI CALCULATOR ====================

function calculateBmi() {
    const date = document.getElementById('bmiDate').value;
    const weight = parseFloat(document.getElementById('bmiWeight').value);
    const heightCm = parseFloat(document.getElementById('bmiHeight').value);

    if (!weight || !heightCm) return showToast('Please enter weight and height', 'error');

    const heightM = heightCm / 100;
    const bmi = weight / (heightM * heightM);
    const bmiRounded = Math.round(bmi * 10) / 10;

    let category = '';
    if (bmi < 18.5) category = 'Underweight';
    else if (bmi < 25) category = 'Normal';
    else if (bmi < 30) category = 'Overweight';
    else category = 'Obese';

    // Update display
    document.getElementById('bmiValueDisplay').textContent = bmiRounded;
    const catEl = document.getElementById('bmiCategory');
    catEl.textContent = category;
    catEl.className = 'bmi-category ' + category.toLowerCase();

    // Save to DB
    db.run(
        `INSERT INTO bmi_records (record_date, weight, height, bmi, category) VALUES (?, ?, ?, ?, ?)`,
        [date, weight, heightCm, bmiRounded, category]
    );
    saveDatabase();

    renderBmiHistory();
    showToast(`BMI: ${bmiRounded} (${category})`, 'success');
}

function deleteBmiRecord(id) {
    db.run('DELETE FROM bmi_records WHERE id = ?', [id]);
    saveDatabase();
    renderBmiHistory();
    showToast('BMI record deleted', 'info');
}

function renderBmiHistory() {
    const tbody = document.getElementById('bmiTableBody');
    const results = db.exec('SELECT * FROM bmi_records ORDER BY record_date DESC LIMIT 30');

    if (!results.length || !results[0].values.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:32px;">No BMI records yet</td></tr>';
        return;
    }

    tbody.innerHTML = results[0].values.map(r => {
        const [id, date, weight, height, bmi, category] = r;
        const catClass = category.toLowerCase();
        return `<tr>
            <td>${date}</td>
            <td>${weight}</td>
            <td>${height}</td>
            <td><strong>${bmi}</strong></td>
            <td><span class="plan-card-badge ${catClass === 'normal' ? '' : catClass === 'underweight' ? 'type-cardio' : catClass === 'overweight' ? 'type-hiit' : 'type-crossfit'}">${category}</span></td>
            <td><button class="btn btn-danger" style="padding:6px 12px;font-size:12px" onclick="deleteBmiRecord(${id})">🗑️</button></td>
        </tr>`;
    }).join('');
}

// ==================== DASHBOARD ====================

function refreshDashboard() {
    // Calories today
    const today = getTodayStr();
    const calRes = db.exec(`SELECT COALESCE(SUM(calories),0) FROM calorie_log WHERE log_date = ?`, [today]);
    document.getElementById('dash-calories-today').textContent = calRes.length ? calRes[0].values[0][0] : 0;

    // Diet plan count
    const dietRes = db.exec('SELECT COUNT(*) FROM diet_plans');
    document.getElementById('dash-diet-count').textContent = dietRes.length ? dietRes[0].values[0][0] : 0;

    // Workout plan count
    const workRes = db.exec('SELECT COUNT(*) FROM workout_plans');
    document.getElementById('dash-workout-count').textContent = workRes.length ? workRes[0].values[0][0] : 0;

    // Latest BMI
    const bmiRes = db.exec('SELECT bmi FROM bmi_records ORDER BY record_date DESC LIMIT 1');
    document.getElementById('dash-bmi-latest').textContent = bmiRes.length && bmiRes[0].values.length ? bmiRes[0].values[0][0] : '—';

    // Dashboard charts
    renderDashboardCharts();
}

function renderDashboardCharts() {
    // Calorie chart (last 7 days)
    const days = [];
    const calData = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        days.push(d.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' }));
        const res = db.exec(`SELECT COALESCE(SUM(calories),0) FROM calorie_log WHERE log_date = ?`, [dateStr]);
        calData.push(res.length ? res[0].values[0][0] : 0);
    }

    renderChart('dashCalorieChart', 'bar', {
        labels: days,
        datasets: [{
            label: 'Calories',
            data: calData,
            backgroundColor: createGradientArray('dashCalorieChart', '#a855f7', '#6366f1'),
            borderRadius: 6,
            borderSkipped: false
        }]
    });

    // Weight chart
    const weightRes = db.exec('SELECT record_date, weight FROM bmi_records ORDER BY record_date ASC LIMIT 20');
    if (weightRes.length && weightRes[0].values.length) {
        renderChart('dashWeightChart', 'line', {
            labels: weightRes[0].values.map(r => r[0]),
            datasets: [{
                label: 'Weight (kg)',
                data: weightRes[0].values.map(r => r[1]),
                borderColor: '#22d3ee',
                backgroundColor: 'rgba(34, 211, 238, 0.1)',
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#22d3ee',
                pointRadius: 5,
                pointHoverRadius: 7
            }]
        });
    } else {
        renderChart('dashWeightChart', 'line', {
            labels: ['No data'],
            datasets: [{
                label: 'Weight (kg)',
                data: [0],
                borderColor: '#22d3ee',
                backgroundColor: 'rgba(34, 211, 238, 0.1)',
            }]
        });
    }
}

// ==================== PROGRESS CHARTS ====================

function refreshProgressCharts() {
    // Weight progress
    const weightRes = db.exec('SELECT record_date, weight FROM bmi_records ORDER BY record_date ASC');
    if (weightRes.length && weightRes[0].values.length) {
        renderChart('progressWeightChart', 'line', {
            labels: weightRes[0].values.map(r => r[0]),
            datasets: [{
                label: 'Weight (kg)',
                data: weightRes[0].values.map(r => r[1]),
                borderColor: '#a855f7',
                backgroundColor: 'rgba(168, 85, 247, 0.1)',
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#a855f7',
                pointRadius: 5,
                pointHoverRadius: 7
            }]
        });
    } else {
        renderChart('progressWeightChart', 'line', {
            labels: ['No data yet'],
            datasets: [{ label: 'Weight (kg)', data: [0], borderColor: '#a855f7' }]
        });
    }

    // Daily calorie intake (last 14 days)
    const calDays = [];
    const calValues = [];
    for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        calDays.push(d.toLocaleDateString('en', { month: 'short', day: 'numeric' }));
        const res = db.exec(`SELECT COALESCE(SUM(calories),0) FROM calorie_log WHERE log_date = ?`, [dateStr]);
        calValues.push(res.length ? res[0].values[0][0] : 0);
    }

    renderChart('progressCalorieChart', 'bar', {
        labels: calDays,
        datasets: [{
            label: 'Calories',
            data: calValues,
            backgroundColor: createGradientArray('progressCalorieChart', '#22d3ee', '#14b8a6'),
            borderRadius: 6,
            borderSkipped: false
        }]
    });

    // BMI history
    const bmiRes = db.exec('SELECT record_date, bmi FROM bmi_records ORDER BY record_date ASC');
    if (bmiRes.length && bmiRes[0].values.length) {
        renderChart('progressBmiChart', 'line', {
            labels: bmiRes[0].values.map(r => r[0]),
            datasets: [{
                label: 'BMI',
                data: bmiRes[0].values.map(r => r[1]),
                borderColor: '#f97316',
                backgroundColor: 'rgba(249, 115, 22, 0.1)',
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#f97316',
                pointRadius: 5,
                pointHoverRadius: 7
            }]
        });
    } else {
        renderChart('progressBmiChart', 'line', {
            labels: ['No data yet'],
            datasets: [{ label: 'BMI', data: [0], borderColor: '#f97316' }]
        });
    }

    // Macro breakdown (today)
    const today = getTodayStr();
    const macroRes = db.exec(
        `SELECT COALESCE(SUM(protein),0), COALESCE(SUM(carbs),0), COALESCE(SUM(fat),0) FROM calorie_log WHERE log_date = ?`,
        [today]
    );
    let protein = 0, carbs = 0, fat = 0;
    if (macroRes.length && macroRes[0].values.length) {
        [protein, carbs, fat] = macroRes[0].values[0];
    }

    renderChart('progressMacroChart', 'doughnut', {
        labels: ['Protein', 'Carbs', 'Fat'],
        datasets: [{
            data: [protein, carbs, fat],
            backgroundColor: ['#a855f7', '#22d3ee', '#f97316'],
            borderWidth: 0,
            hoverOffset: 8
        }]
    }, {
        cutout: '65%',
        plugins: {
            legend: { position: 'bottom', labels: { color: '#94a3b8', padding: 16, font: { size: 13 } } }
        }
    });
}

// ==================== CHART HELPERS ====================

function renderChart(canvasId, type, data, extraOpts = {}) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    // Destroy existing chart
    if (charts[canvasId]) {
        charts[canvasId].destroy();
    }

    const defaultOpts = {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
            legend: {
                display: type !== 'bar',
                labels: { color: '#94a3b8', font: { size: 12, family: 'Inter' } }
            }
        },
        scales: type === 'doughnut' ? {} : {
            x: {
                grid: { color: 'rgba(255,255,255,0.04)' },
                ticks: { color: '#64748b', font: { size: 11 } }
            },
            y: {
                grid: { color: 'rgba(255,255,255,0.04)' },
                ticks: { color: '#64748b', font: { size: 11 } },
                beginAtZero: true
            }
        }
    };

    // Merge options
    const options = deepMerge(defaultOpts, extraOpts);

    charts[canvasId] = new Chart(ctx, { type, data, options });
}

function createGradientArray(canvasId, color1, color2) {
    // Return solid colors as fallback (gradient on individual bars)
    return color1;
}

function deepMerge(target, source) {
    const output = { ...target };
    for (const key in source) {
        if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
            output[key] = deepMerge(target[key] || {}, source[key]);
        } else {
            output[key] = source[key];
        }
    }
    return output;
}

// ==================== REFRESH ALL ====================

function refreshAll() {
    refreshDashboard();
    renderDietPlans();
    renderWorkoutPlans();
    refreshCalories();
    renderBmiHistory();
}

// ==================== UTILITIES ====================

function escHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${message}</span>`;

    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ==================== START APP ====================

document.addEventListener('DOMContentLoaded', initApp);
