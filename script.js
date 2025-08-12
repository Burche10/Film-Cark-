class FilmCarki {
    constructor() {
        this.films = [
            'Inception', 'The Matrix', 'Interstellar', 'Pulp Fiction',
            'Fight Club', 'The Godfather', 'Forrest Gump', 'Titanic'
        ];
        this.isSpinning = false;
        this.currentRotation = 0;
        
        this.init();
    }

    init() {
        this.loadFilms();
        this.setupEventListeners();
        this.renderWheel();
        this.renderFilmList();
    }

    loadFilms() {
        const savedFilms = localStorage.getItem('filmCarkiFilms');
        if (savedFilms) {
            this.films = JSON.parse(savedFilms);
        }
    }

    saveFilms() {
        localStorage.setItem('filmCarkiFilms', JSON.stringify(this.films));
    }

    setupEventListeners() {
        // Çark çevirme butonu
        document.getElementById('spinBtn').addEventListener('click', () => {
            this.spinWheel();
        });

        // Film ekleme butonu
        document.getElementById('addFilmBtn').addEventListener('click', () => {
            this.addFilm();
        });

        // Enter tuşu ile film ekleme
        document.getElementById('filmInput').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.addFilm();
            }
        });

        // Preset film butonları
        document.querySelectorAll('.preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const filmName = btn.dataset.film;
                if (!this.films.includes(filmName)) {
                    this.films.push(filmName);
                    this.saveFilms();
                    this.renderWheel();
                    this.renderFilmList();
                }
            });
        });

        // Letterboxd import butonu
        document.getElementById('importWatchlistBtn').addEventListener('click', () => {
            this.importFromLetterboxd();
        });
    }

    async importFromLetterboxd() {
        const username = document.getElementById('letterboxdUsername').value.trim();
        const includeWatched = document.getElementById('includeWatched').checked;
        const includeWatchlist = document.getElementById('includeWatchlist').checked;
        
        if (!username) {
            this.showLetterboxdStatus('Lütfen Letterboxd kullanıcı adınızı girin.', 'error');
            return;
        }

        if (!includeWatched && !includeWatchlist) {
            this.showLetterboxdStatus('En az bir seçenek seçmelisiniz.', 'error');
            return;
        }

        const importBtn = document.getElementById('importWatchlistBtn');
        const originalText = importBtn.textContent;
        
        try {
            importBtn.disabled = true;
            importBtn.textContent = 'İçe Aktarılıyor...';
            this.showLetterboxdStatus('Filmler getiriliyor...', 'loading');

            console.log(`Starting import for user: ${username}`);
            console.log(`Include watched: ${includeWatched}, Include watchlist: ${includeWatchlist}`);

            const films = await this.fetchLetterboxdFilms(username, includeWatched, includeWatchlist);
            
            console.log(`Total films fetched: ${films.length}`);
            
            if (films.length > 0) {
                // Mevcut filmlerle birleştir (duplicate'ları önle)
                const newFilms = films.filter(film => !this.films.includes(film));
                
                console.log(`New films to add: ${newFilms.length}`);
                console.log('Sample new films:', newFilms.slice(0, 5));
                
                if (newFilms.length > 0) {
                    this.films = [...this.films, ...newFilms];
                    this.saveFilms();
                    this.renderWheel();
                    this.renderFilmList();
                    
                    this.showLetterboxdStatus(
                        `${newFilms.length} yeni film eklendi! Toplam: ${this.films.length} film`, 
                        'success'
                    );
                } else {
                    this.showLetterboxdStatus('Tüm filmler zaten mevcut.', 'success');
                }
            } else {
                this.showLetterboxdStatus('Film bulunamadı. Profil gizli olabilir veya film listesi boş olabilir.', 'error');
            }
        } catch (error) {
            console.error('Letterboxd import error:', error);
            
            let errorMessage = 'Filmler getirilirken hata oluştu.';
            
            if (error.message.includes('proxy')) {
                errorMessage = 'Proxy servisleri çalışmıyor. Lütfen daha sonra tekrar deneyin.';
            } else if (error.message.includes('parse')) {
                errorMessage = 'Sayfa yapısı değişmiş olabilir. Lütfen daha sonra tekrar deneyin.';
            } else if (error.message.includes('fetch')) {
                errorMessage = 'İnternet bağlantısı veya proxy sorunu. Lütfen tekrar deneyin.';
            }
            
            this.showLetterboxdStatus(errorMessage, 'error');
        } finally {
            importBtn.disabled = false;
            importBtn.textContent = originalText;
        }
    }

    async fetchLetterboxdFilms(username, includeWatched, includeWatchlist) {
        const films = [];
        
        try {
            // Önce RSS feed'leri dene (daha güvenilir)
            if (includeWatched) {
                try {
                    const watchedFilms = await this.fetchFromRSS(`https://letterboxd.com/${username}/rss/`);
                    if (watchedFilms.length > 0) {
                        console.log(`RSS: Found ${watchedFilms.length} watched films`);
                        films.push(...watchedFilms);
                    }
                } catch (error) {
                    console.log('RSS failed for watched films, trying scraping...');
                    const watchedFilms = await this.scrapeLetterboxdPage(`https://letterboxd.com/${username}/films/`);
                    films.push(...watchedFilms);
                }
            }
            
            if (includeWatchlist) {
                try {
                    const watchlistFilms = await this.fetchFromRSS(`https://letterboxd.com/${username}/rss/watchlist/`);
                    if (watchlistFilms.length > 0) {
                        console.log(`RSS: Found ${watchlistFilms.length} watchlist films`);
                        films.push(...watchlistFilms);
                    }
                } catch (error) {
                    console.log('RSS failed for watchlist, trying scraping...');
                    const watchlistFilms = await this.scrapeLetterboxdPage(`https://letterboxd.com/${username}/watchlist/`);
                    films.push(...watchlistFilms);
                }
            }
            
            // Duplicate'ları kaldır
            const uniqueFilms = [...new Set(films)];
            console.log(`Total unique films: ${uniqueFilms.length}`);
            
            return uniqueFilms;
        } catch (error) {
            throw new Error('Letterboxd verileri alınamadı');
        }
    }

    async fetchFromRSS(rssUrl) {
        try {
            console.log(`Trying RSS: ${rssUrl}`);
            
            // RSS feed'i doğrudan fetch et (CORS yok)
            const response = await fetch(rssUrl);
            if (!response.ok) {
                throw new Error(`RSS fetch failed: ${response.status}`);
            }
            
            const xmlText = await response.text();
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
            
            // RSS'den film başlıklarını çıkar
            const items = xmlDoc.querySelectorAll('item');
            const films = [];
            
            items.forEach(item => {
                const title = item.querySelector('title');
                if (title && title.textContent) {
                    const filmTitle = title.textContent.trim();
                    // RSS'de genellikle "Film Title (Year)" formatında olur
                    const cleanTitle = filmTitle.replace(/\s*\(\d{4}\)\s*$/, '').trim();
                    if (cleanTitle && !films.includes(cleanTitle)) {
                        films.push(cleanTitle);
                    }
                }
            });
            
            console.log(`RSS: Found ${films.length} films`);
            return films;
        } catch (error) {
            console.log('RSS fetch failed:', error);
            throw error;
        }
    }

    async scrapeLetterboxdPage(url) {
        try {
            // Birden fazla proxy servisi dene
            const proxyServices = [
                `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`,
                `https://cors-anywhere.herokuapp.com/${url}`,
                `https://thingproxy.freeboard.io/fetch/${url}`,
                `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`
            ];

            let html = null;
            let lastError = null;

            // Her proxy servisini sırayla dene
            for (const proxyUrl of proxyServices) {
                try {
                    console.log(`Trying proxy: ${proxyUrl}`);
                    
                    if (proxyUrl.includes('allorigins.win')) {
                        // AllOrigins formatı
                        const response = await fetch(proxyUrl);
                        const data = await response.json();
                        if (data.contents) {
                            html = data.contents;
                            break;
                        }
                    } else if (proxyUrl.includes('cors-anywhere')) {
                        // CORS Anywhere formatı
                        const response = await fetch(proxyUrl);
                        if (response.ok) {
                            html = await response.text();
                            break;
                        }
                    } else if (proxyUrl.includes('thingproxy')) {
                        // ThingProxy formatı
                        const response = await fetch(proxyUrl);
                        if (response.ok) {
                            html = await response.text();
                            break;
                        }
                    } else if (proxyUrl.includes('codetabs')) {
                        // CodeTabs formatı
                        const response = await fetch(proxyUrl);
                        if (response.ok) {
                            html = await response.text();
                            break;
                        }
                    }
                } catch (error) {
                    console.log(`Proxy failed: ${proxyUrl}`, error);
                    lastError = error;
                    continue;
                }
            }

            if (!html) {
                throw new Error(`Tüm proxy servisleri başarısız: ${lastError?.message || 'Bilinmeyen hata'}`);
            }

            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            
            // Güncellenmiş film selector'ları - Letterboxd'ın farklı HTML yapılarını destekle
            const selectors = [
                // Ana film başlıkları
                '.film-detail-content h2 a',
                '.poster-container img[alt]',
                // Alternatif selector'lar
                '.film-poster img[alt]',
                '.poster img[alt]',
                '.film-detail h2 a',
                '.film-title a',
                // Grid layout için
                '.poster img[alt]',
                '.film-poster img[alt]',
                // Liste layout için
                '.film-detail-content h2 a',
                '.film-detail h2 a'
            ];

            const films = [];
            
            // Her selector'ı dene
            for (const selector of selectors) {
                const elements = doc.querySelectorAll(selector);
                if (elements.length > 0) {
                    console.log(`Found ${elements.length} films with selector: ${selector}`);
                    
                    elements.forEach(element => {
                        let filmTitle = '';
                        
                        if (element.tagName === 'A') {
                            filmTitle = element.textContent.trim();
                        } else if (element.tagName === 'IMG') {
                            filmTitle = element.alt.trim();
                        }
                        
                        // Film başlığını temizle ve kontrol et
                        if (filmTitle && 
                            filmTitle.length > 1 && 
                            !films.includes(filmTitle) &&
                            !filmTitle.includes('Add to list') &&
                            !filmTitle.includes('Remove from list')) {
                            films.push(filmTitle);
                        }
                    });
                    
                    // Eğer film bulunduysa diğer selector'ları deneme
                    if (films.length > 0) break;
                }
            }

            // Debug bilgisi
            console.log(`Total films found: ${films.length}`);
            console.log('Sample films:', films.slice(0, 5));
            
            return films;
        } catch (error) {
            console.error('Scraping error:', error);
            throw new Error(`Sayfa parse edilemedi: ${error.message}`);
        }
    }

    showLetterboxdStatus(message, type) {
        const statusElement = document.getElementById('letterboxdStatus');
        statusElement.textContent = message;
        statusElement.className = `letterboxd-status ${type}`;
        
        // 5 saniye sonra mesajı temizle
        setTimeout(() => {
            statusElement.textContent = '';
            statusElement.className = 'letterboxd-status';
        }, 5000);
    }

    addFilm() {
        const input = document.getElementById('filmInput');
        const filmName = input.value.trim();
        
        if (filmName && !this.films.includes(filmName)) {
            this.films.push(filmName);
            this.saveFilms();
            this.renderWheel();
            this.renderFilmList();
            input.value = '';
            
            // Başarı mesajı
            this.showMessage(`${filmName} başarıyla eklendi!`, 'success');
        } else if (this.films.includes(filmName)) {
            this.showMessage('Bu film zaten listede mevcut!', 'error');
        }
    }

    removeFilm(filmName) {
        const index = this.films.indexOf(filmName);
        if (index > -1) {
            this.films.splice(index, 1);
            this.saveFilms();
            this.renderWheel();
            this.renderFilmList();
            this.showMessage(`${filmName} listeden çıkarıldı!`, 'success');
        }
    }

    renderWheel() {
        const wheel = document.getElementById('wheel');
        wheel.innerHTML = '';
        
        if (this.films.length === 0) {
            wheel.innerHTML = '<div style="display: flex; align-items: center; justify-content: center; height: 100%; color: white; font-size: 1.2rem;">Film ekleyin</div>';
            return;
        }

        // Film sayısına göre çark boyutunu ayarla
        const baseSize = 300; // Temel boyut (desktop) - 400'den 300'e düşürüldü
        const minSize = 200;  // Minimum boyut - 250'den 200'e düşürüldü
        const maxSize = 450;  // Maksimum boyut - 600'den 450'ye düşürüldü
        
        // Film sayısı arttıkça çark büyüsün (daha iyi okunabilirlik için)
        let wheelSize = baseSize;
        if (this.films.length > 12) {
            wheelSize = Math.min(maxSize, baseSize + (this.films.length - 12) * 10); // 15'ten 10'a düşürüldü
        } else if (this.films.length < 6) {
            wheelSize = Math.max(minSize, baseSize - (6 - this.films.length) * 15); // 20'den 15'e düşürüldü
        }
        
        // Çark boyutunu güncelle
        wheel.style.width = `${wheelSize}px`;
        wheel.style.height = `${wheelSize}px`;
        
        // Film dilimi boyutunu hesapla
        const sliceAngle = 360 / this.films.length;
        const colors = [
            '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4',
            '#feca57', '#ff9ff3', '#54a0ff', '#5f27cd',
            '#ff9ff3', '#54a0ff', '#5f27cd', '#ff6b6b'
        ];

        this.films.forEach((film, index) => {
            const slice = document.createElement('div');
            slice.className = 'film-slice';
            slice.style.transform = `rotate(${index * sliceAngle}deg)`;
            slice.style.background = colors[index % colors.length];
            
            // Film adını kısalt (çok uzunsa)
            let displayText = film;
            if (film.length > 20) {
                displayText = film.substring(0, 17) + '...';
            }
            
            slice.textContent = displayText;
            slice.title = film; // Tam adı tooltip olarak göster
            
            // Film sayısına göre font boyutunu ayarla
            let fontSize = Math.max(0.7, Math.min(1.2, 12 / this.films.length));
            slice.style.fontSize = `${fontSize}rem`;
            
            wheel.appendChild(slice);
        });
        
        // Çark boyutunu CSS'e kaydet (responsive için)
        document.documentElement.style.setProperty('--wheel-size', `${wheelSize}px`);
    }

    renderFilmList() {
        const filmList = document.getElementById('filmList');
        filmList.innerHTML = '';
        
        this.films.forEach(film => {
            const filmItem = document.createElement('div');
            filmItem.className = 'film-item';
            filmItem.innerHTML = `
                <span>${film}</span>
                <button class="remove-btn" onclick="filmCarki.removeFilm('${film}')">Kaldır</button>
            `;
            filmList.appendChild(filmItem);
        });
    }

    spinWheel() {
        if (this.isSpinning || this.films.length === 0) return;
        
        this.isSpinning = true;
        const wheel = document.getElementById('wheel');
        const spinBtn = document.getElementById('spinBtn');
        
        // Buton durumunu güncelle
        spinBtn.disabled = true;
        spinBtn.textContent = 'Çevriliyor...';
        
        // Rastgele dönüş açısı hesapla
        const randomSpins = Math.floor(Math.random() * 5) + 5; // 5-10 tam tur
        const randomAngle = Math.floor(Math.random() * 360);
        const totalRotation = this.currentRotation + (randomSpins * 360) + randomAngle;
        
        // Çarkı döndür
        wheel.style.transform = `rotate(${totalRotation}deg)`;
        this.currentRotation = totalRotation;
        
        // Dönüş tamamlandıktan sonra sonucu göster
        setTimeout(() => {
            this.showResult(randomAngle);
            this.isSpinning = false;
            spinBtn.disabled = false;
            spinBtn.textContent = 'Çarkı Çevir!';
        }, 4000);
    }

    showResult(finalAngle) {
        const sliceAngle = 360 / this.films.length;
        const selectedIndex = Math.floor(((360 - (finalAngle % 360)) / sliceAngle)) % this.films.length;
        const selectedFilm = this.films[selectedIndex];
        
        const resultElement = document.getElementById('selectedFilm');
        resultElement.innerHTML = `
            <div style="font-size: 3rem; margin-bottom: 20px;">🎬</div>
            <div style="font-size: 2.5rem; margin-bottom: 15px; cursor: pointer;" 
                 onclick="filmCarki.searchFilm('${selectedFilm}')" 
                 title="Bu film hakkında daha fazla bilgi için tıklayın">
                ${selectedFilm}
            </div>
            <div style="font-size: 1.2rem; color: #666; margin-bottom: 20px;">Bu filmi izlemeye ne dersin?</div>
            <div style="display: flex; gap: 15px; justify-content: center; flex-wrap: wrap;">
                <a href="https://www.google.com/search?q=${encodeURIComponent(selectedFilm + ' film')}" 
                   target="_blank" 
                   class="search-link google-search">
                    🔍 Google'da Ara
                </a>
                <a href="https://www.imdb.com/find?q=${encodeURIComponent(selectedFilm)}" 
                   target="_blank" 
                   class="search-link imdb-search">
                    🎭 IMDB'de Ara
                </a>
                <a href="https://letterboxd.com/search/films/${encodeURIComponent(selectedFilm)}/" 
                   target="_blank" 
                   class="search-link letterboxd-search">
                    📚 Letterboxd'da Ara
                </a>
            </div>
        `;
        
        // Sonuç alanını vurgula
        resultElement.style.animation = 'pulse 0.5s ease-in-out';
        setTimeout(() => {
            resultElement.style.animation = '';
        }, 500);
        
        // Başarı mesajı
        this.showMessage(`Seçilen film: ${selectedFilm}!`, 'success');
    }

    searchFilm(filmName) {
        // Film adını Google'da ara
        const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(filmName + ' film')}`;
        window.open(searchUrl, '_blank');
    }

    showMessage(message, type = 'info') {
        // Mevcut mesaj varsa kaldır
        const existingMessage = document.querySelector('.message');
        if (existingMessage) {
            existingMessage.remove();
        }
        
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        messageDiv.textContent = message;
        messageDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 25px;
            border-radius: 10px;
            color: white;
            font-weight: 600;
            z-index: 1000;
            animation: slideIn 0.3s ease-out;
            background: ${type === 'success' ? '#4ecdc4' : type === 'error' ? '#ff6b6b' : '#667eea'};
        `;
        
        document.body.appendChild(messageDiv);
        
        // 3 saniye sonra mesajı kaldır
        setTimeout(() => {
            messageDiv.style.animation = 'slideOut 0.3s ease-in';
            setTimeout(() => messageDiv.remove(), 300);
        }, 3000);
    }
}

// CSS animasyonları
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
    
    @keyframes pulse {
        0% { transform: scale(1); }
        50% { transform: scale(1.05); }
        100% { transform: scale(1); }
    }
`;
document.head.appendChild(style);

// Uygulamayı başlat
let filmCarki;
document.addEventListener('DOMContentLoaded', () => {
    filmCarki = new FilmCarki();
});
