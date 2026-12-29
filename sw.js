// Service Worker for Static Tools PWA
const CACHE_NAME = 'static-tools-v33';

// Files to cache on install
const PRECACHE_URLS = [
  '/tools/',
  '/tools/index.html',
  '/tools/manifest.json',

  '/tools/style.css',

  '/tools/spidey/index.html',

  '/tools/rank-it/index.html',

  '/tools/sleeptimer/index.html',

  '/tools/streaks/index.html',

  '/tools/torch/index.html',

  '/tools/wheel-of-fortune/index.html',

  '/tools/parrot/index.html',

  '/tools/tic-tac-toe/index.html',
  '/tools/tic-tac-toe/title.webp',
  '/tools/tic-tac-toe/scene.js',
  '/tools/tic-tac-toe/clay/stage/stage.js',
  '/tools/tic-tac-toe/clay/lib/claykit.js',
  '/tools/tic-tac-toe/clay/lib/claywasm.js',
  '/tools/tic-tac-toe/clay/lib/claypost.js',
  '/tools/tic-tac-toe/clay/lib/claystage.js',
  '/tools/tic-tac-toe/clay/lib/claytext.js',
  '/tools/tic-tac-toe/clay/lib/claydoodle.js',
  '/tools/tic-tac-toe/clay/lib/claystickers.js',
  '/tools/tic-tac-toe/clay/lib/clayalive.js',

  '/tools/connect-4/index.html',

  '/tools/strategery/index.html',

  '/tools/minesweeper/index.html',

  '/tools/workouts/index.html',
  '/tools/workouts/app.js',
  '/tools/workouts/styles.css',

  '/tools/montag/index.html',
  '/tools/montag/main.js',
  '/tools/montag/engine/state.js',
  '/tools/montag/engine/utils.js',
  '/tools/montag/engine/icons.js',
  '/tools/montag/engine/ui.js',
  '/tools/montag/engine/waves.js',
  '/tools/montag/engine/effects.js',
  '/tools/montag/tasks/file-sort.js',
  '/tools/montag/tasks/spam-delete.js',
  '/tools/montag/tasks/defrag.js',
  '/tools/montag/tasks/data-pipeline.js',

  '/tools/snake/index.html',
  '/tools/snake/js/main.js',
  '/tools/snake/js/game.js',
  '/tools/snake/js/levels.js',
  '/tools/snake/js/renderer.js',
  '/tools/snake/js/input.js',
  '/tools/snake/js/random.js',

  '/tools/cut/index.html',

  '/tools/note/index.html',

  '/tools/stickies/index.html',

  '/tools/fridrich/index.html',

  '/tools/backwards/index.html',

  '/tools/scribbles/index.html',
  '/tools/scribbles/new-words.json',
];

// Install event - cache core assets
self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function(cache) {
        return cache.addAll(PRECACHE_URLS);
      })
      .then(function() {
        // Activate immediately without waiting
        return self.skipWaiting();
      })
  );
});

// Activate event - clean up old caches
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys()
      .then(function(cacheNames) {
        return Promise.all(
          cacheNames
            .filter(function(name) {
              return name !== CACHE_NAME;
            })
            .map(function(name) {
              return caches.delete(name);
            })
        );
      })
      .then(function() {
        // Take control of all pages immediately
        return self.clients.claim();
      })
  );
});

// Fetch event - network first for HTML, cache first for assets
self.addEventListener('fetch', function(event) {
  const request = event.request;

  // Only handle GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Skip cross-origin requests (like oat CSS/JS from CDN)
  if (!request.url.startsWith(self.location.origin)) {
    return;
  }

  // For HTML, JS and JSON data: network first, fallback to cache
  // This ensures pull-to-refresh gets fresh content
  var isHTML = request.headers.get('Accept').includes('text/html');
  var isJS = request.url.endsWith('.js') && !request.url.endsWith('sw.js');
  var isJSON = request.url.endsWith('.json');
  if (isHTML || isJS || isJSON) {
    event.respondWith(
      fetch(request)
        .then(function(response) {
          // Clone and cache the fresh response
          var responseClone = response.clone();
          caches.open(CACHE_NAME)
            .then(function(cache) {
              cache.put(request, responseClone);
            });
          return response;
        })
        .catch(function() {
          // Network failed, try cache
          return caches.match(request);
        })
    );
    return;
  }

  // For other assets: cache first, fallback to network
  event.respondWith(
    caches.match(request)
      .then(function(cachedResponse) {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(request)
          .then(function(response) {
            // Cache the new resource
            const responseClone = response.clone();
            caches.open(CACHE_NAME)
              .then(function(cache) {
                cache.put(request, responseClone);
              });
            return response;
          });
      })
  );
});

// Listen for messages to update cache
self.addEventListener('message', function(event) {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});
