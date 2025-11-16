// server.js
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto'); // For generating user IDs and hashing passwords
const jwt = require('jsonwebtoken');

// A secret key used to verify the user's login token.
const JWT_SECRET = 'your_super_secret_jwt_key';

const app = express();
const PORT = 3000;

// Middleware setup
app.use(express.json()); // Parses incoming JSON requests
app.use(express.urlencoded({ extended: true })); // Parses form data
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static('public')); 

// In-memory data structures
let cartData = {}; // Stores cart: { 'userId': [{productId: 101, size: 'M', color: 'Red', quantity: 1, name: '...', price: 10.00}, ...] }

// --- Data Persistence Utilities ---

// Simple utility to save user data back to the file
function saveUsersData() {
    const usersPath = path.join(__dirname, 'users.json');
    try {
        fs.writeFileSync(usersPath, JSON.stringify(users, null, 2), 'utf8');
        console.log("Users data saved successfully.");
    } catch (error) {
        console.error("Error saving users data:", error.message);
    }
}

// Simple utility to save products data back to the file
function saveProductsData() {
    const productsPath = path.join(__dirname, 'products.json');
    try {
        fs.writeFileSync(productsPath, JSON.stringify(products, null, 2), 'utf8');
        console.log("Products data saved successfully.");
    } catch (error) {
        console.error("Error saving products data:", error.message);
    }
}

// Cart Persistence Utility 
function saveCartData() {
    const cartsPath = path.join(__dirname, 'carts.json');
    try {
        fs.writeFileSync(cartsPath, JSON.stringify(cartData, null, 2), 'utf8');
    } catch (error) {
        console.error("Error saving cart data:", error.message);
    }
}


// --- Load Data ---
let products = [];
let users = [];
let orders = [];

function loadDataFiles() {
    try {
        const productsPath = path.join(__dirname, 'products.json');
        const usersPath = path.join(__dirname, 'users.json');
        const ordersPath = path.join(__dirname, 'orders.json');
        const cartsPath = path.join(__dirname, 'carts.json'); 

        // If files do not exist, create them with empty arrays/objects
        if (!fs.existsSync(productsPath)) fs.writeFileSync(productsPath, JSON.stringify([], null, 2), 'utf8');
        if (!fs.existsSync(usersPath)) fs.writeFileSync(usersPath, JSON.stringify([], null, 2), 'utf8');
        if (!fs.existsSync(ordersPath)) fs.writeFileSync(ordersPath, JSON.stringify([], null, 2), 'utf8');
        if (!fs.existsSync(cartsPath)) fs.writeFileSync(cartsPath, JSON.stringify({}, null, 2), 'utf8');

        // Load data from files
        products = JSON.parse(fs.readFileSync(productsPath, 'utf8'));
        users = JSON.parse(fs.readFileSync(usersPath, 'utf8'));
        orders = JSON.parse(fs.readFileSync(ordersPath, 'utf8'));
        cartData = JSON.parse(fs.readFileSync(cartsPath, 'utf8'));

    } catch (error) {
        console.error("Failed to load JSON data files. Ensure they exist and contain valid JSON content (e.g., [] or {}).");
        console.error("Error details:", error.message);
        process.exit(1);
    }
}
loadDataFiles();

// --- Cookie Utilities (Manual Implementation) ---
function parseCookies(req) {
    const list = {};
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return list;

    cookieHeader.split(';').forEach(function(cookie) {
        let [name, ...rest] = cookie.split('=');
        name = name.trim();
        if (name) {
            list[name] = decodeURIComponent(rest.join('='));
        }
    });
    return list;
}

function setCookie(res, name, value, options = {}) {
    let cookieString = `${name}=${encodeURIComponent(value)}`;
    if (options.expires) {
        cookieString += `; Expires=${options.expires.toUTCString()}`;
    }
    if (options.maxAge) {
        cookieString += `; Max-Age=${options.maxAge}`;
    }
    if (options.httpOnly) {
        cookieString += `; HttpOnly`;
    }
    if (options.path) {
        cookieString += `; Path=${options.path}`;
    }
    if (options.secure) { 
        cookieString += `; Secure`;
    }
    cookieString += `; SameSite=Lax`;

    const prev = res.getHeader('Set-Cookie');
    if (!prev) {
        res.setHeader('Set-Cookie', cookieString);
    } else if (Array.isArray(prev)) {
        res.setHeader('Set-Cookie', [...prev, cookieString]);
    } else {
        res.setHeader('Set-Cookie', [prev, cookieString]);
    }
}

// --- JWT Middleware ---
function authenticateToken(req, res, next) {
    // Check for Authorization header (API calls)
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    // Check for cookie-based userId (Web routes often use this for cart)
    const cookies = parseCookies(req);
    const userId = cookies.userId;

    if (token) {
        jwt.verify(token, JWT_SECRET, (err, user) => {
            if (err) {
                // Allow guest behavior if token is bad, but only for cart API
                req.user = { id: userId || 'guest' };
                if (req.originalUrl.includes('/api/cart')) {
                    return next(); 
                }
                return res.status(403).json({ message: 'Invalid or expired token.' });
            }
            req.user = user;
            next();
        });
    } else if (userId) {
        // Fallback for cookie-based identification (used by web views)
        req.user = { id: userId };
        next();
    } else {
        // Default to guest if no token and no cookie is set
        req.user = { id: 'guest-' + crypto.randomUUID() };
        if (req.originalUrl.includes('/api/cart')) {
            return next(); 
        }
        return res.status(401).json({ message: 'Authentication required.' });
    }
}

// --- HTML Template (Includes Client-Side JS and Search Bar) ---
function createHtml(req, title, bodyContent) {
    const cookies = parseCookies(req);
    const userId = cookies.userId || 'guest';
    const currentCart = cartData[userId] || [];
    const cartItemCount = currentCart.reduce((sum, item) => sum + item.quantity, 0);

    const isAuthenticated = users.some(u => u.id === userId && userId.startsWith('guest-') === false);
    
    // Admin link removed. My Orders is shown for logged-in users.
    const authLink = isAuthenticated ? 
        `
        <a href="/orders" class="hover:text-pink-200 transition duration-150">My Orders</a>
        <a href="/logout" id="logout-link" class="bg-white text-pink-500 px-3 py-1 rounded-full font-semibold hover:bg-pink-100 transition duration-150">Logout</a>
        ` :
        `<a href="/login" class="bg-white text-pink-500 px-3 py-1 rounded-full font-semibold hover:bg-pink-100 transition duration-150">Login</a>
         <a href="/register" class="bg-white text-pink-500 px-3 py-1 rounded-full font-semibold hover:bg-pink-100 transition duration-150">Register</a>`;
    
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title} | Tiny Trendz</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');
        body { font-family: 'Inter', sans-serif; }
        .product-card:hover { transform: translateY(-3px); }
    </style>
</head>
<body class="bg-gray-50 min-h-screen flex flex-col">
    <header class="bg-pink-500 shadow-md p-4 text-white">
        <div class="container mx-auto flex justify-between items-center">
            <a href="/" class="text-2xl font-bold flex items-center">
                <span class="mr-2">✨</span> Tiny Trendz
            </a>
            
            <form action="/" method="GET" class="flex items-center mx-4 flex-grow max-w-lg">
                <input type="search" name="q" placeholder="Search products..." 
                       value="${req.query.q || ''}"
                       class="w-full p-2 rounded-l-lg text-gray-800 focus:outline-none focus:ring-2 focus:ring-pink-300">
                <button type="submit" class="bg-pink-600 p-2 rounded-r-lg hover:bg-pink-700 transition duration-150">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="white" class="w-5 h-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.197 5.197a7.5 7.5 0 0 0 10.607 10.607Z" />
                    </svg>
                </button>
            </form>

            <nav class="space-x-4 flex items-center">
                <a href="/" class="hover:text-pink-200 transition duration-150">Home</a>
                <a href="/about" class="hover:text-pink-200 transition duration-150">About</a>
                <a href="/contact" class="hover:text-pink-200 transition duration-150">Contact</a>
                
                <a href="/cart" class="hover:text-pink-200 transition duration-150 flex items-center space-x-1">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-6 h-6">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.023.832l.236 1.636c.219 1.512 1.488 2.64 3.03 2.64h8.55c1.542 0 2.81-1.128 3.03-2.64l.236-1.636c.068-.489.513-.832 1.023-.832h1.386a.75.75 0 0 1 0 1.5H21.411a.75.75 0 0 1-.726.54l-.271 1.884c-.397 2.756-2.778 4.908-5.597 4.908H8.847c-2.819 0-5.2-2.152-5.597-4.908L2.065 5.582a.75.75 0 0 1-.726-.54H.75a.75.75 0 0 1 0-1.5H2.25Z" />
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 14.25a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z" />
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12.75 14.25a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z" />
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9.75 14.25a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z" />
                    </svg>

                    <span>Cart (<span id="cart-count">${cartItemCount}</span>)</span>
                </a>
                
                ${authLink}
            </nav>
        </div>
    </header>

    <main class="container mx-auto p-6 flex-grow">
        ${bodyContent}
    </main>

    <footer class="bg-gray-900 text-gray-300 mt-12 pt-10">
        <div class="container mx-auto p-6 grid grid-cols-2 md:grid-cols-4 gap-8 border-b border-gray-700 pb-8">
            <div>
                <h3 class="text-2xl font-bold text-pink-500 mb-4">Tiny Trendz ✨</h3>
                <p class="text-sm">
                    High-quality, safe, and adorable baby products—made affordable for every family.
                </p>
                <div class="mt-4 flex space-x-3">
                    <a href="#" class="text-gray-400 hover:text-pink-500 transition duration-150" title="Facebook">
                        <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M22.258 1H1.742C1.332 1 1 1.332 1 1.742v20.516C1 22.668 1.332 23 1.742 23h10.748v-8.384H9.68v-3.418h2.79v-2.58c0-2.77 1.688-4.27 4.156-4.27 1.18 0 2.19.088 2.486.126v2.85h-1.67c-1.316 0-1.572.628-1.572 1.545v2.02h3.14l-.51 3.418h-2.63v8.384h3.19c.41 0 .742-.332.742-.742V1.742C23 1.332 22.668 1 22.258 1z"/></svg>
                    </a>
                    <a href="#" class="text-gray-400 hover:text-pink-500 transition duration-150" title="Instagram">
                         <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2c2.613 0 2.946.01 3.987.058 1.05.048 1.79.215 2.427.462.668.257 1.25.602 1.815 1.168.565.565.91 1.147 1.168 1.815.247.637.414 1.377.462 2.427.048 1.04.058 1.373.058 3.987s-.01 2.946-.058 3.987c-.048 1.05-.215 1.79-.462 2.427-.257.668-.602 1.25-1.168 1.815-.565.565-1.147.91-1.815 1.168-.637.247-1.377.414-2.427.462-1.04.048-1.373.058-3.987.058s-2.946-.01-3.987-.058c-1.05-.048-1.79-.215-2.427-.462-.668-.257-1.25-.602-1.815-1.168-.565-.565-1.147-.91-1.168-1.815-.247-.637-.414-1.377-.462-2.427-.048-1.04-.058-1.373-.058-3.987s.01-2.946.058-3.987c.048-1.05.215-1.79.462-2.427.257-.668.602-1.25 1.168-1.815.565-.565 1.147-.91 1.815-1.168.637-.247 1.377-.414 2.427-.462C9.054 2.01 9.387 2 12 2zm0 1.5c-2.585 0-2.883.01-3.91.056-.998.046-1.554.21-1.95.365-.436.166-.757.36-1.04.643-.283.283-.477.604-.643 1.04-.155.396-.319.952-.365 1.95-.046 1.027-.056 1.325-.056 3.91s.01 2.883.056 3.91c.046.998.21 1.554.365 1.95.166.436.36.757.643 1.04.283.283.604.477 1.04.643.396.155.952.319 1.95.365 1.027.046 1.325.056 3.91.056s2.883-.01 3.91-.056c.998-.046 1.554-.21 1.95-.365.436-.166.757-.36 1.04-.643.283.283.604.477 1.04.643.396.155.952.319 1.95.365 1.027.046 1.325.056 3.91.056s-.01-2.883-.056-3.91c-.046-.998-.21-1.554-.365-1.95-.166-.436-.36-.757-.643-1.04-.283-.283-.604-.477-1.04-.643-.396-.155-.952-.319-1.95-.365-1.027-.046-1.325-.056-3.91-.056zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 1.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM17.5 6.25a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5z"/></svg>
                    </a>
                </div>
            </div>

            <div>
                <h4 class="text-lg font-semibold text-white mb-4">Quick Links</h4>
                <ul class="space-y-2 text-sm">
                    <li><a href="/" class="hover:text-pink-500 transition duration-150">Home</a></li>
                    <li><a href="/about" class="hover:text-pink-500 transition duration-150">About Us</a></li>
                    <li><a href="/contact" class="hover:text-pink-500 transition duration-150">Contact</a></li>
                    <li><a href="/cart" class="hover:text-pink-500 transition duration-150">Shopping Cart</a></li>
                </ul>
            </div>
            
            <div>
                <h4 class="text-lg font-semibold text-white mb-4">Customer Care</h4>
                <ul class="space-y-2 text-sm">
                    <li><a href="/orders" class="hover:text-pink-500 transition duration-150">My Orders</a></li>
                    <li><a href="#" class="hover:text-pink-500 transition duration-150">Shipping Policy</a></li>
                    <li><a href="#" class="hover:text-pink-500 transition duration-150">Returns & Exchanges</a></li>
                    <li><a href="#" class="hover:text-pink-500 transition duration-150">FAQ</a></li>
                </ul>
            </div>
            
            <div>
                <h4 class="text-lg font-semibold text-white mb-4">Get In Touch</h4>
                <p class="text-sm space-y-2">
                    <span class="block">Email: support@tinytrendz.com</span>
                    <span class="block">Phone: (555) 123-4567</span>
                    <span class="block">Address: 123 Trendz Lane, Babyville</span>
                </p>
            </div>
        </div>
        
        <div class="container mx-auto p-4 text-center text-gray-500 text-sm">
            &copy; 2025 Tiny Trendz. All rights reserved. | Simple Express Store Demo
        </div>
    </footer>

    <script>
        // --- Utility Functions for Client-Side JS ---
        function getCookie(name) {
            const value = \`; \${document.cookie}\`;
            const parts = value.split(\`; \${name}=\`);
            if (parts.length === 2) return parts.pop().split(';').shift();
        }

        const showMessage = (message, isError = false) => {
            let msgBox = document.getElementById('message-box');
            if (!msgBox) {
                msgBox = document.createElement('div');
                msgBox.id = 'message-box';
                msgBox.className = 'fixed top-4 right-4 p-4 rounded-lg shadow-xl text-white transition-opacity duration-300 z-50';
                document.body.appendChild(msgBox);
            }
            msgBox.textContent = message;
            msgBox.className = \`fixed top-4 right-4 p-4 rounded-lg shadow-xl text-white transition-opacity duration-300 z-50 \${isError ? 'bg-red-500' : 'bg-green-500'} opacity-100\`;
            
            setTimeout(() => {
                msgBox.className = msgBox.className.replace('opacity-100', 'opacity-0');
            }, 3000);
        };
        // --- END Utility Functions ---

        let currentUserId = getCookie('userId');
        if (!currentUserId) {
            currentUserId = 'guest-' + Math.random().toString(36).substring(2, 9);
            document.cookie = 'userId=' + currentUserId + '; max-age=' + (60 * 60 * 24 * 7) + '; path=/'; // 7 days
        }

        function saveToken(token) {
            if (token) localStorage.setItem('token', token);
        }

        function getToken() {
            return localStorage.getItem('token');
        }
        
        async function updateCartCount() {
            try {
                const response = await fetch('/api/cart', {
                    headers: {
                        'Authorization': 'Bearer ' + (getToken() || '')
                    }
                });
                const cart = await response.json();
                const count = cart.reduce((sum, item) => sum + item.quantity, 0);
                document.getElementById('cart-count').textContent = count;
            } catch (error) {
                console.error('Error fetching cart count:', error);
                document.getElementById('cart-count').textContent = 'Error';
            }
        }

        // --- CLIENT-SIDE FUNCTION TO HANDLE OPTIONS ---
        async function addToCartWithOptions(productId, quantity = 1, size = null, color = null) {
            const quantityInput = document.getElementById('quantity');
            const finalQuantity = quantityInput ? parseInt(quantityInput.value) : quantity;

            // Only grab options from the DOM if we are on the product page
            const selectedSize = document.getElementById('selectedSize')?.value || size;
            const selectedColor = document.getElementById('selectedColor')?.value || color;

            if (finalQuantity <= 0 || isNaN(finalQuantity)) {
                showMessage('Quantity must be 1 or more.', true);
                return;
            }
            
            // Basic selection validation only if selectors are present
            const sizeOptions = document.querySelectorAll('.size-option');
            const colorOptions = document.querySelectorAll('.color-option');

            if (sizeOptions.length > 0 && (!selectedSize || selectedSize === '')) {
                showMessage('Please select a size.', true);
                return;
            }
            if (colorOptions.length > 0 && (!selectedColor || selectedColor === '')) {
                showMessage('Please select a color.', true);
                return;
            }


            try {
                const token = getToken();
                const headers = { 'Content-Type': 'application/json' };
                if (token) headers['Authorization'] = 'Bearer ' + token;

                const response = await fetch('/api/cart/add', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ 
                        productId: parseInt(productId), 
                        quantity: finalQuantity,
                        size: selectedSize, 
                        color: selectedColor 
                    })
                });

                if (response.ok) {
                    showMessage(\`Added \${finalQuantity} item(s) to cart!\`);
                    updateCartCount();
                } else {
                    const error = await response.json();
                    showMessage(\`Error: \${error.message || 'Could not add to cart'}\`, true);
                }
            } catch (error) {
                console.error('Network error:', error);
                showMessage('Network error while adding to cart.', true);
            }
        }
        
        // This function is still used by the homepage cards (no options)
        async function addToCart(productId, quantity = 1) {
            // For simple product cards, call the main function with null options
            addToCartWithOptions(productId, quantity, null, null);
        }


        async function updateCartItemQuantity(productId, newQuantity, size = null, color = null) {
            const finalQuantity = parseInt(newQuantity);
            
            // In the client-side cart logic, the size/color are passed directly from data attributes on the input element
            
            if (finalQuantity < 0 || isNaN(finalQuantity)) {
                showMessage('Quantity must be 0 or more.', true);
                return; 
            }

            try {
                const token = getToken();
                const headers = { 'Content-Type': 'application/json' };
                if (token) headers['Authorization'] = 'Bearer ' + token;

                const response = await fetch('/api/cart/update', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ 
                        productId: parseInt(productId), 
                        quantity: finalQuantity,
                        size, // Pass size for variant matching
                        color // Pass color for variant matching
                    })
                });

                if (response.ok) {
                    const result = await response.json();
                    
                    if (finalQuantity === 0) {
                        showMessage('Item removed from cart!');
                    } else {
                        showMessage('Quantity updated!');
                    }
                    
                    refreshCartPage();
                    updateCartCount(); 

                } else {
                    const error = await response.json();
                    showMessage(\`Error: \${error.message || 'Could not update quantity'}\`, true);
                    refreshCartPage(); 
                }
            } catch (error) {
                console.error('Network error:', error);
                showMessage('Network error while updating quantity.', true);
                refreshCartPage();
            }
        }

        async function removeItem(productId, size, color) {
            // Pass the options to the update function with quantity 0
            updateCartItemQuantity(productId, 0, size, color); 
        }

        async function refreshCartPage() {
            try {
                const response = await fetch('/cart');
                const html = await response.text();
                const parser = new DOMParser();
                const doc = parser.parseFromString(html, 'text/html');
                const newMainContent = doc.querySelector('main').innerHTML;
                document.querySelector('main').innerHTML = newMainContent;
                attachCartEventListeners();
            } catch (error) {
                console.error('Error refreshing cart page:', error);
            }
        }
        
        function attachCartEventListeners() {
            document.querySelectorAll('.remove-item-btn').forEach(button => {
                button.onclick = () => {
                    const productId = parseInt(button.dataset.productId);
                    const size = button.dataset.size;
                    const color = button.dataset.color;
                    removeItem(productId, size, color);
                };
            });
        }
        
        if (window.location.pathname === '/cart') {
            document.addEventListener('DOMContentLoaded', attachCartEventListeners);
        }

        document.addEventListener('DOMContentLoaded', updateCartCount);

        document.getElementById('logout-link')?.addEventListener('click', (e) => {
            e.preventDefault();
            document.cookie = 'userId=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
            document.cookie = 'isLoggedIn=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
            localStorage.removeItem('token');
            window.location.href = '/'; 
        });

        async function handleAuthResponse(resp) {
            try {
                const body = await resp.json();
                if (resp.ok) {
                    if (body.token) saveToken(body.token);
                }
                return body;
            } catch (e) {
                return { message: 'Invalid response' };
            }
        }

        document.addEventListener('DOMContentLoaded', () => {
            const loginForm = document.getElementById('login-form');
            if (loginForm) {
                loginForm.addEventListener('submit', async function(e) {
                    e.preventDefault();
                    const messageEl = document.getElementById('auth-message');
                    const username = e.target.username.value;
                    const password = e.target.password.value;

                    messageEl.className = 'mt-4 text-center font-medium text-gray-500';
                    messageEl.textContent = 'Logging in...';

                    try {
                        const response = await fetch('/api/auth/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ username, password })
                        });

                        const result = await handleAuthResponse(response);

                        if (response.ok) {
                            messageEl.className = 'mt-4 text-center font-medium text-green-600';
                            messageEl.textContent = 'Login successful! Redirecting...';
                            
                            // Check the URL for the checkout redirect parameter
                            const urlParams = new URLSearchParams(window.location.search);
                            const redirectUrl = urlParams.get('checkout_required') === 'true' ? '/checkout' : '/';
                            
                            window.location.href = redirectUrl; 
                        } else {
                            messageEl.className = 'mt-4 text-center font-medium text-red-600';
                            messageEl.textContent = result.message || 'Login failed.';
                        }
                    } catch (error) {
                        messageEl.className = 'mt-4 text-center font-medium text-red-600';
                        messageEl.textContent = 'Network error during login.';
                    }
                });
            }

            const registerForm = document.getElementById('register-form');
            if (registerForm) {
                registerForm.addEventListener('submit', async function(e) {
                    e.preventDefault();
                    const messageEl = document.getElementById('auth-message');
                    const username = e.target.username.value;
                    const password = e.target.password.value;

                    messageEl.className = 'mt-4 text-center font-medium text-gray-500';
                    messageEl.textContent = 'Registering...';

                    try {
                        const response = await fetch('/api/auth/register', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ username, password })
                        });

                        const result = await handleAuthResponse(response);

                        if (response.ok) {
                            messageEl.className = 'mt-4 text-center font-medium text-green-600';
                            messageEl.textContent = 'Registration successful! You are now logged in and redirecting...';
                            
                            // Check the URL for the checkout redirect parameter
                            const urlParams = new URLSearchParams(window.location.search);
                            const redirectUrl = urlParams.get('checkout_required') === 'true' ? '/checkout' : '/';
                            
                            window.location.href = redirectUrl; 
                        } else {
                            messageEl.className = 'mt-4 text-center font-medium text-red-600';
                            messageEl.textContent = result.message || 'Registration failed.';
                        }
                    } catch (error) {
                        messageEl.className = 'mt-4 text-center font-medium text-red-600';
                        messageEl.textContent = 'Network error during registration.';
                    }
                });
            }
        });

    </script>
</body>
</html>
    `;
}


// --- API Routes ---

app.get('/api/products', (req, res) => {
    res.json(products);
});

app.post('/api/auth/register', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ message: 'Username and password are required.' });
    }

    if (users.find(u => u.username === username)) {
        return res.status(409).json({ message: 'Username already exists.' });
    }

    const hashedPassword = crypto.createHash('sha256').update(password).digest('hex');

    const newUser = {
        id: crypto.randomUUID(),
        username,
        password: hashedPassword,
        createdAt: new Date().toISOString()
    };
    users.push(newUser);
    saveUsersData();

    const payload = { id: newUser.id, username: newUser.username };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });

    setCookie(res, 'userId', newUser.id, { maxAge: 86400 * 7, path: '/' });
    setCookie(res, 'isLoggedIn', 'true', { maxAge: 86400 * 7, path: '/' });

    res.status(201).json({ 
        message: 'Registration successful!', 
        user: { id: newUser.id, username: newUser.username },
        token
    });
});

app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    const user = users.find(u => u.username === username);

    if (!user) {
        return res.status(401).json({ message: 'Invalid username or password.' });
    }

    const hashedPasswordCheck = crypto.createHash('sha256').update(password).digest('hex');

    if (user.password !== hashedPasswordCheck) {
        return res.status(401).json({ message: 'Invalid username or password.' });
    }

    const payload = { id: user.id, username: user.username };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });

    setCookie(res, 'userId', user.id, { maxAge: 86400 * 7, path: '/' });
    setCookie(res, 'isLoggedIn', 'true', { maxAge: 86400 * 7, path: '/' });

    res.json({ message: 'Login successful!', user: { id: user.id, username: user.username }, token });
});


app.get('/api/cart', (req, res) => {
    const cookies = parseCookies(req);
    const userId = cookies.userId || 'guest';
    const currentCart = cartData[userId] || [];
    res.json(currentCart);
});

// --- UPDATED CART ADD API (Handles Variants) ---
app.post('/api/cart/add', authenticateToken, (req, res) => {
    // We now accept size and color
    const { productId, quantity, size, color } = req.body; 
    const userId = req.user?.id || parseCookies(req).userId || 'guest';

    if (typeof productId !== 'number' || typeof quantity !== 'number' || quantity <= 0) {
        return res.status(400).json({ message: 'Invalid product ID or quantity.' });
    }

    const product = products.find(p => p.id === productId);
    if (!product) {
        return res.status(404).json({ message: 'Product not found.' });
    }
    
    // Determine the variant key for searching/storing
    const itemSize = size || null;
    const itemColor = color || null;

    let currentCart = cartData[userId] || [];
    
    // Find item based on both productId AND its options
    const itemIndex = currentCart.findIndex(item => 
        item.productId === productId &&
        item.size === itemSize &&
        item.color === itemColor
    );

    if (itemIndex > -1) {
        currentCart[itemIndex].quantity += quantity;
    } else {
        currentCart.push({ 
            productId, 
            quantity, 
            name: product.name, 
            price: product.price,
            size: itemSize,   // New field
            color: itemColor  // New field
        });
    }

    cartData[userId] = currentCart;
    saveCartData(); 
    res.json({ message: 'Item added to cart.', cart: currentCart });
});

// --- UPDATED CART UPDATE API (Handles Variants) ---
app.post('/api/cart/update', authenticateToken, (req, res) => {
    const { productId, quantity, size, color } = req.body;
    const userId = req.user?.id || parseCookies(req).userId || 'guest';

    if (typeof productId !== 'number' || typeof quantity !== 'number' || quantity < 0) {
        return res.status(400).json({ message: 'Invalid product ID or quantity.' });
    }
    
    // Determine the variant key for searching/storing
    const itemSize = size || null;
    const itemColor = color || null;

    let currentCart = cartData[userId] || [];
    
    // Find item based on both productId AND its options
    const itemIndex = currentCart.findIndex(item => 
        item.productId === productId &&
        item.size === itemSize &&
        item.color === itemColor
    );


    if (itemIndex > -1) {
        if (quantity === 0) {
            currentCart.splice(itemIndex, 1); 
            cartData[userId] = currentCart;
            saveCartData(); 
            return res.json({ message: 'Item removed.', cart: currentCart });
        } else {
            currentCart[itemIndex].quantity = quantity;
            cartData[userId] = currentCart;
            saveCartData(); 
            return res.json({ message: 'Quantity updated.', cart: currentCart });
        }
    } else {
        return res.status(404).json({ message: 'Item not found in cart.' });
    }
});


app.delete('/api/cart/remove/:productId', authenticateToken, (req, res) => {
    // This simple DELETE route can be complex if we don't pass options. 
    // We recommend using the POST /api/cart/update with quantity 0, which handles variants.
    // Keeping this simple version for legacy, but it might remove all variants of a product ID!
    
    const productId = parseInt(req.params.productId);
    const userId = req.user?.id || parseCookies(req).userId || 'guest';

    if (typeof productId !== 'number') {
        return res.status(400).json({ message: 'Invalid product ID.' });
    }

    let currentCart = cartData[userId] || [];
    const initialLength = currentCart.length;

    // This will remove ALL items with that product ID, regardless of size/color.
    currentCart = currentCart.filter(item => item.productId !== productId); 

    if (currentCart.length === initialLength) {
        return res.status(404).json({ message: 'Item not found in cart.' });
    }

    cartData[userId] = currentCart;
    saveCartData(); 
    res.json({ message: 'Item removed successfully.', cart: currentCart });
});

// --- Web Routes ---

const webRouter = express.Router();

function getCurrentCart(req) {
    const cookies = parseCookies(req);
    const userId = cookies.userId || 'guest';
    return { userId, currentCart: cartData[userId] || [] };
}


// ----------------------------------------------------------------------
// --- Home page - Product Listing (Handles Search, Sort, and Filter) ---
// ----------------------------------------------------------------------
webRouter.get('/', (req, res) => {
    const searchQuery = req.query.q ? req.query.q.toLowerCase() : '';
    const sort = req.query.sort || 'default'; // e.g., 'price_asc', 'name_desc'
    const categoryFilter = req.query.category || 'all'; // e.g., 'clothing', 'toys'

    let filteredProducts = products;
    let searchHeader = 'Tiny Trendz Newborn Collection';

    // --- 1. SEARCH FILTERING ---
    if (searchQuery) {
        filteredProducts = products.filter(p => 
            p.name.toLowerCase().includes(searchQuery) ||
            p.description.toLowerCase().includes(searchQuery)
        );
        searchHeader = `Search Results for "${searchQuery}"`;
    }

    // --- 2. CATEGORY FILTERING (Applied after search) ---
    // Get all unique categories from all products
    const allCategories = [...new Set(products.map(p => p.category).filter(Boolean))];

    if (categoryFilter !== 'all' && categoryFilter) {
        filteredProducts = filteredProducts.filter(p => 
            p.category && p.category.toLowerCase() === categoryFilter.toLowerCase()
        );
        searchHeader = `${categoryFilter.charAt(0).toUpperCase() + categoryFilter.slice(1)} Collection`;
        if (searchQuery) {
             searchHeader += ` (Searched: "${searchQuery}")`;
        }
    }

    // --- 3. SORTING ---
    filteredProducts.sort((a, b) => {
        if (sort === 'price_asc') {
            return a.price - b.price;
        }
        if (sort === 'price_desc') {
            return b.price - a.price;
        }
        if (sort === 'name_asc') {
            return a.name.localeCompare(b.name);
        }
        if (sort === 'name_desc') {
            return b.name.localeCompare(b.name);
        }
        return 0; // 'default' or unknown sort
    });

    // --- 4. GENERATING HTML CONTENT ---

    // Generate Category Filter buttons
    const categoryButtons = allCategories.map(cat => {
        const isActive = categoryFilter.toLowerCase() === cat.toLowerCase();
        const activeClass = isActive ? 'bg-pink-500 text-white' : 'bg-white text-pink-600 hover:bg-pink-50';
        return `
            <a href="/?q=${req.query.q || ''}&sort=${sort}&category=${cat}" 
               class="px-4 py-2 rounded-full text-sm font-semibold border border-pink-500 transition duration-150 ${activeClass}">
                ${cat.charAt(0).toUpperCase() + cat.slice(1)}
            </a>
        `;
    }).join('');

    // Add 'All' button
    const allActive = categoryFilter === 'all' ? 'bg-pink-500 text-white' : 'bg-white text-pink-600 hover:bg-pink-50';
    const allButton = `<a href="/?q=${req.query.q || ''}&sort=${sort}&category=all" 
                       class="px-4 py-2 rounded-full text-sm font-semibold border border-pink-500 transition duration-150 ${allActive}">
                        All Products
                    </a>`;

    const filterSortControls = `
        <div class="max-w-7xl mx-auto mb-8 border-b border-pink-100 pb-4">
            <div class="mb-4">
                <h3 class="text-lg font-semibold text-gray-700 mb-2">Filter by Category:</h3>
                <div class="flex flex-wrap gap-2">
                    ${allButton}
                    ${categoryButtons}
                </div>
            </div>

            <div>
                <h3 class="text-lg font-semibold text-gray-700 mb-2">Sort By:</h3>
                <select 
                    onchange="window.location.href = '/?q=${req.query.q || ''}&category=${categoryFilter}&sort=' + this.value"
                    class="p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500 text-gray-700"
                >
                    <option value="default" ${sort === 'default' ? 'selected' : ''}>Default</option>
                    <option value="price_asc" ${sort === 'price_asc' ? 'selected' : ''}>Price: Low to High</option>
                    <option value="price_desc" ${sort === 'price_desc' ? 'selected' : ''}>Price: High to Low</option>
                    <option value="name_asc" ${sort === 'name_asc' ? 'selected' : ''}>Name: A to Z</option>
                    <option value="name_desc" ${sort === 'name_desc' ? 'selected' : ''}>Name: Z to A</option>
                </select>
            </div>
        </div>
    `;

    let productCards = filteredProducts.map(p => {
        const themeClass = 'text-pink-600'; 
        const priceColor = 'bg-pink-500';

        return `
            <div class="product-card bg-white p-4 rounded-xl shadow-lg border border-gray-100 flex flex-col justify-between transform transition duration-300 hover:shadow-xl">
                <a href="/product/${p.id}">
                    <img src="${p.imageUrl || 'https://placehold.co/400x300/CCCCCC/000000?text=No+Image'}" alt="${p.name}" 
                        onerror="this.onerror=null;this.src='https://placehold.co/400x300/CCCCCC/000000?text=Image+Unavailable';"
                        class="w-full h-48 object-cover rounded-lg mb-4 border border-gray-200">
                </a>
                <div class="flex flex-col flex-grow">
                    <h3 class="text-xl font-semibold mb-2 ${themeClass} leading-tight">${p.name}</h3>
                    <p class="text-sm text-gray-500 mb-1">${p.category ? `Category: ${p.category}` : ''}</p>
                    <p class="text-2xl font-bold ${themeClass} mb-4">$${p.price.toFixed(2)}</p>
                </div>
                <button data-product-id="${p.id}" onclick="addToCartWithOptions(${p.id})" class="w-full ${priceColor} text-white font-bold py-2 rounded-lg mt-auto hover:opacity-90 transition duration-150 shadow-md">
                    Add to Cart
                </button>
            </div>
        `;
    }).join('');
    
    if (filteredProducts.length === 0 && (searchQuery || categoryFilter !== 'all')) {
         productCards = `
            <div class="col-span-4 text-center py-10">
                <p class="text-xl text-gray-500">No products found matching your criteria.</p>
                ${searchQuery ? `<p class="text-gray-400">Search: "${searchQuery}"</p>` : ''}
                ${categoryFilter !== 'all' ? `<p class="text-gray-400">Category: ${categoryFilter}</p>` : ''}
            </div>
         `;
    }


    const content = `
        <h1 class="text-4xl font-bold text-center text-pink-600 mb-10">${searchHeader}</h1>
        
        ${filterSortControls}

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 max-w-7xl mx-auto">
            ${productCards}
        </div>
    `;
    res.send(createHtml(req, searchHeader, content));
});

// Single Product Page (Handles Dynamic Selectors)
webRouter.get('/product/:id', (req, res) => {
    const productId = parseInt(req.params.id);
    const product = products.find(p => p.id === productId);

    if (!product) {
        // Renders a custom 404-like error for a product not found
        const content = `
            <h1 class="text-3xl font-bold text-red-500 mb-4">Product Not Found</h1>
            <p>The product with ID ${productId} does not exist.</p>
        `;
        return res.status(404).send(createHtml(req, '404 Not Found', content));
    }

    const themeClass = 'text-pink-600';
    const buttonColor = 'bg-pink-500';

    // --- 1. Dynamic Size Selector HTML ---
    let sizeSelectorHtml = '';
    if (product.availableSizes && product.availableSizes.length > 0) {
        // Create buttons for each size, marking the first one as selected
        const sizeButtons = product.availableSizes.map((size, index) => `
            <button 
                data-type="size" 
                data-value="${size}"
                class="size-option px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:border-pink-500 transition duration-150 ${index === 0 ? 'bg-pink-100 border-pink-500 shadow-md' : 'bg-white'}"
                onclick="selectOption(this, 'selectedSize')"
            >
                ${size}
            </button>
        `).join('');

        sizeSelectorHtml = `
            <div class="mb-6">
                <h3 class="text-lg font-semibold text-gray-800 mb-2">Select Size:</h3>
                <div id="size-options" class="flex flex-wrap gap-3">
                    ${sizeButtons}
                    <input type="hidden" id="selectedSize" value="${product.availableSizes[0] || ''}">
                </div>
            </div>
        `;
    }

    // --- 2. Dynamic Color Selector HTML ---
    let colorSelectorHtml = '';
    if (product.availableColors && product.availableColors.length > 0) {
        // Define a simple utility function to get Tailwind color class based on the color name
        const getColorClass = (colorName) => {
            const lower = colorName.toLowerCase().replace(/\s/g, '');
            if (lower.includes('pink')) return 'bg-pink-400';
            if (lower.includes('blue') || lower.includes('teal')) return 'bg-blue-400';
            if (lower.includes('mint')) return 'bg-green-300';
            if (lower.includes('white') || lower.includes('natural')) return 'bg-gray-200 border border-gray-400';
            if (lower.includes('lavender')) return 'bg-purple-300';
            if (lower.includes('yellow')) return 'bg-yellow-400';
            if (lower.includes('gray')) return 'bg-gray-400';
            if (lower.includes('rainbow')) return 'bg-gradient-to-r from-red-400 via-yellow-400 to-blue-400';
            if (lower.includes('clear')) return 'bg-white border border-gray-400';
            return 'bg-gray-500'; // Default
        };
        
        // Create color swatches (circles), marking the first one as selected
        const colorSwatches = product.availableColors.map((color, index) => `
            <span 
                data-type="color" 
                data-value="${color}"
                title="${color}"
                class="color-option w-8 h-8 rounded-full shadow-md cursor-pointer ring-offset-2 hover:ring-2 hover:ring-pink-500 transition duration-150 ${getColorClass(color)} ${index === 0 ? 'ring-2 ring-pink-500' : ''}"
                style="${color.toLowerCase() === 'rainbow' ? 'background-image: linear-gradient(to right, #f87171, #facc15, #3b82f6);' : ''}"
                onclick="selectOption(this, 'selectedColor')"
            >
                <input type="hidden" name="color-name" value="${color}">
            </span>
        `).join('');

        colorSelectorHtml = `
            <div class="mb-8">
                <h3 class="text-lg font-semibold text-gray-800 mb-2">Select Color:</h3>
                <div id="color-options" class="flex flex-wrap gap-3">
                    ${colorSwatches}
                    <input type="hidden" id="selectedColor" value="${product.availableColors[0] || ''}">
                </div>
            </div>
        `;
    }


    const content = `
        <div class="flex flex-col lg:flex-row gap-10 bg-white p-8 rounded-xl shadow-2xl max-w-6xl mx-auto">
            
            <div class="lg:w-1/2">
                <img src="${product.imageUrl || 'https://placehold.co/600x450/CCCCCC/000000?text=No+Image'}" alt="${product.name}" 
                    onerror="this.onerror=null;this.src='https://placehold.co/600x450/CCCCCC/000000?text=Image+Unavailable';"
                    class="w-full h-auto object-cover rounded-xl shadow-md border border-gray-100 transition duration-500 hover:scale-[1.01]">
            </div>
            
            <div class="lg:w-1/2 flex flex-col justify-between">
                <div>
                    <h1 class="text-4xl font-extrabold ${themeClass} mb-2">${product.name}</h1>
                    
                    <p class="text-3xl font-bold ${themeClass} mb-6 border-b border-pink-100 pb-4">$${product.price.toFixed(2)}</p>

                    ${sizeSelectorHtml}
                    ${colorSelectorHtml}

                    <h2 class="text-xl font-semibold text-gray-800 mb-2 mt-4 border-t border-gray-100 pt-4">Product Details</h2>
                    <p class="text-gray-700 mb-8 leading-relaxed p-4 bg-gray-50 rounded-lg border border-gray-200">
                        ${product.description || 'No detailed description is currently available for this item.'}
                    </p>

                    <div class="flex items-center space-x-4 mb-8">
                        <label for="quantity" class="block text-lg font-medium text-gray-700">Quantity:</label>
                        <input type="number" id="quantity" value="1" min="1" class="w-20 p-2 border border-gray-300 rounded-lg text-center focus:ring-2 focus:ring-pink-500">
                    </div>
                </div>
                
                <button onclick="addToCartWithOptions(${product.id})" class="w-full ${buttonColor} text-white font-bold py-3 rounded-lg text-xl hover:bg-pink-600 transition duration-150 shadow-lg mt-auto">
                    Add to Cart
                </button>
            </div>
        </div>
        
        <script>
            function selectOption(element, hiddenInputId) {
                const parent = element.parentNode;
                const type = element.dataset.type;
                const value = element.dataset.value;

                // 1. Remove selected state from all options of this type
                parent.querySelectorAll('.' + type + '-option').forEach(opt => {
                    opt.classList.remove('bg-pink-100', 'border-pink-500', 'shadow-md', 'ring-2', 'ring-pink-500');
                    if (type === 'size') {
                        opt.classList.add('bg-white');
                    }
                });

                // 2. Add selected state to the clicked element
                if (type === 'size') {
                    element.classList.add('bg-pink-100', 'border-pink-500', 'shadow-md');
                } else if (type === 'color') {
                    element.classList.add('ring-2', 'ring-pink-500');
                }

                // 3. Update the hidden input field
                document.getElementById(hiddenInputId).value = value;
            }
        </script>
    `;
    res.send(createHtml(req, product.name, content));
});

// Cart Page (Displays Variants)
webRouter.get('/cart', (req, res) => {
    const { currentCart } = getCurrentCart(req);

    const total = currentCart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    let cartRows = currentCart.length > 0 ? currentCart.map(item => {
        // ➡️ Find the product to get the image URL
        const productDetail = products.find(p => p.id === item.productId);
        const imageUrl = productDetail ? productDetail.imageUrl : 'https://placehold.co/80x80/CCCCCC/000000?text=No+Img';
        
        // ➡️ Format options for display
        let optionsDisplay = '';
        if (item.size) { optionsDisplay += `<span class="text-xs text-gray-500 block">Size: ${item.size}</span>`; }
        if (item.color) { optionsDisplay += `<span class="text-xs text-gray-500 block">Color: ${item.color}</span>`; }


        return `
            <tr class="border-b hover:bg-pink-50">
                <td class="p-4 flex items-center space-x-3">
                    <img src="${imageUrl}" alt="${item.name}" class="w-16 h-16 object-cover rounded-md border border-gray-200">
                    <div>
                        <div class="font-medium">${item.name}</div>
                        ${optionsDisplay} 
                    </div>
                </td>
                <td class="p-4">$${item.price.toFixed(2)}</td>
                
                <td class="p-4">
                    <input 
                        type="number" 
                        value="${item.quantity}" 
                        min="0" 
                        data-product-id="${item.productId}"
                        data-size="${item.size || ''}"  data-color="${item.color || ''}" onchange="updateCartItemQuantity(${item.productId}, this.value, this.dataset.size, this.dataset.color)"
                        class="w-16 p-1 border border-gray-300 rounded text-center"
                    >
                </td>

                <td class="p-4 font-semibold">$${(item.price * item.quantity).toFixed(2)}</td>
                <td class="p-4">
                    <button 
                        data-product-id="${item.productId}" 
                        data-size="${item.size || ''}"
                        data-color="${item.color || ''}"
                        class="remove-item-btn text-red-500 hover:text-red-700 transition duration-150 font-medium text-sm border border-red-300 rounded px-2 py-1"
                        onclick="removeItem(${item.productId}, this.dataset.size, this.dataset.color)"
                    >
                        Remove
                    </button>
                </td>
            </tr>
        `;
    }).join('') : `
        <tr>
            <td colspan="5" class="p-8 text-center text-gray-500">Your cart is empty. Time to shop!</td>
        </tr>
    `;

    const content = `
        <h1 class="text-4xl font-bold text-pink-600 mb-8">Your Shopping Cart</h1>
        <div class="bg-white p-6 rounded-xl shadow-lg max-w-5xl mx-auto">
            <table class="min-w-full text-left">
                <thead>
                    <tr class="border-b-2 border-pink-500 text-pink-600">
                        <th class="p-4">Product</th>
                        <th class="p-4">Price</th>
                        <th class="p-4">Quantity</th>
                        <th class="p-4">Subtotal</th>
                        <th class="p-4">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${cartRows}
                </tbody>
            </table>
            <div class="flex justify-end p-4 mt-4 border-t-2 border-gray-100">
                <p class="text-2xl font-bold text-pink-600">Total: $${total.toFixed(2)}</p>
            </div>
            <div class="mt-6 text-right">
                <a 
                    href="/checkout" 
                    class="inline-block text-center bg-pink-500 text-white font-bold py-3 px-8 rounded-lg text-xl hover:bg-pink-600 transition duration-150 shadow-lg ${currentCart.length === 0 ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}"
                >
                    Proceed to Checkout
                </a>
            </div>
        </div>
    `;
    res.send(createHtml(req, 'Cart', content));
});

// Checkout Page (with Security Check - Pass products list)
webRouter.get("/checkout", (req, res) => {
    const { userId, currentCart } = getCurrentCart(req);

    // SECURITY CHECK: If user is a guest or not registered, redirect to login
    const isGuest = userId.startsWith('guest-');
    const userExists = users.some(u => u.id === userId && userId.startsWith('guest-') === false);

    if (isGuest || !userExists) {
        // ➡️ ADDED: Redirect with query parameter to signal the login page why they were redirected
        return res.redirect('/login?checkout_required=true'); 
    }

    if (currentCart.length === 0) {
        return res.redirect('/cart'); 
    }

    const totalItems = currentCart.reduce((t, i) => t + i.quantity, 0);
    const totalPrice = currentCart.reduce((t, i) => t + (i.price * i.quantity), 0);

    // ➡️ Passing products for EJS to lookup images
    res.render("checkout", { 
        totalItems, 
        totalPrice, 
        currentCart,
        products // Pass the products array
    }); 
});

// Place Order
webRouter.post("/place-order", (req, res) => {
    const { userId, currentCart } = getCurrentCart(req);
    
    // Check if user is registered (not guest)
    const userExists = users.some(u => u.id === userId && userId.startsWith('guest-') === false);
    if (!userExists) {
        // Should not happen if redirected from checkout, but good fail-safe
        return res.status(401).send(createHtml(req, 'Error', '<div class="text-red-500">Please log in to complete your order.</div>'));
    }

    if (currentCart.length === 0) {
        return res.redirect('/cart'); 
    }
    
    const newOrder = {
        id: Date.now(),
        userId: userId,
        items: currentCart,
        total: currentCart.reduce((t, i) => t + (i.price * i.quantity), 0),
        date: new Date().toISOString()
    };
    
    orders.push(newOrder);
    try {
        fs.writeFileSync(path.join(__dirname, 'orders.json'), JSON.stringify(orders, null, 2));
    } catch (e) {
        console.error("Could not save orders.json:", e);
    }

    // Clear cart for the user and persist the change
    delete cartData[userId];
    saveCartData();

    res.render("order-confirmed", { orderId: newOrder.id }); 
});

// --- Order History Page ---
webRouter.get('/orders', (req, res) => {
    const cookies = parseCookies(req);
    const userId = cookies.userId;

    // Security Check: Ensure a registered user is logged in
    const isAuthenticated = users.some(u => u.id === userId && userId.startsWith('guest-') === false);
    if (!isAuthenticated) {
        return res.redirect('/login');
    }

    // Filter orders specific to this user
    const userOrders = orders.filter(o => o.userId === userId).sort((a, b) => b.id - a.id); // Latest first

    let ordersContent = '';

    if (userOrders.length === 0) {
        ordersContent = `
            <p class="text-xl text-gray-500 text-center py-10">You haven't placed any orders yet.</p>
        `;
    } else {
        userOrders.map(order => {
            const date = new Date(order.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
            const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

            // List the items in the order
            const itemDetails = order.items.map(item => {
                let optionsDisplay = '';
                if (item.size) { optionsDisplay += `Size: ${item.size}`; }
                if (item.color) { optionsDisplay += (optionsDisplay ? ', ' : '') + `Color: ${item.color}`; }

                return `
                    <li class="flex justify-between text-sm text-gray-600 border-b border-dashed border-gray-100 py-1">
                        <span>${item.name} (${item.quantity}x)</span>
                        <span class="font-medium text-pink-500">${optionsDisplay}</span>
                    </li>
                `;
            }).join('');


            ordersContent += `
                <div class="bg-white p-6 rounded-xl shadow-md border border-pink-100 mb-6 transition duration-300 hover:shadow-lg">
                    <div class="flex justify-between items-center border-b pb-3 mb-3">
                        <h3 class="text-xl font-bold text-pink-600">Order ID: #${order.id}</h3>
                        <span class="text-lg font-bold text-pink-600">$${order.total.toFixed(2)}</span>
                    </div>
                    
                    <div class="grid grid-cols-2 gap-4 text-gray-700 mb-4">
                        <div>
                            <span class="font-semibold">Placed On:</span> ${date}
                        </div>
                        <div>
                            <span class="font-semibold">Total Items:</span> ${itemCount}
                        </div>
                    </div>

                    <h4 class="font-semibold text-gray-800 mb-2 mt-4">Items Ordered:</h4>
                    <ul class="list-none space-y-1 p-2 bg-gray-50 rounded-lg">
                        ${itemDetails}
                    </ul>
                </div>
            `;
        });
    }

    const content = `
        <h1 class="text-4xl font-bold text-pink-600 mb-8 text-center">My Order History</h1>
        <div class="max-w-3xl mx-auto">
            ${ordersContent}
        </div>
    `;

    res.send(createHtml(req, 'Order History', content));
});


// About Us Page
webRouter.get('/about', (req, res) => {
    const content = `
        <div class="max-w-4xl mx-auto bg-white p-10 rounded-xl shadow-xl">
            <h1 class="text-4xl font-bold text-pink-600 mb-6 text-center">About Tiny Trendz</h1>
            <p class="text-lg text-gray-700 mb-6 leading-relaxed">
                Tiny Trendz was founded with a simple mission: to provide high-quality, safe, and adorable baby products without the high-end price tag. We believe that every baby deserves the best start in life, and that shouldn't come at the cost of your family budget.
            </p>
            <h2 class="text-2xl font-semibold text-pink-500 mb-4 mt-8">Our Commitment</h2>
            <ul class="list-disc list-inside space-y-2 text-gray-700">
                <li><strong class="text-pink-600">Safety First:</strong> All our products, from bodysuits to feeding bottles, are rigorously tested to meet global safety standards.</li>
                <li><strong class="text-pink-600">Sustainability:</strong> We prioritize eco-friendly and organic materials wherever possible to protect your baby and the planet.</li>
                <li><strong class="text-pink-600">Affordability:</strong> By sourcing directly, we cut out the middleman, ensuring you get the best value.</li>
            </ul>
            <p class="text-center text-gray-500 mt-8 italic">
                Thank you for choosing Tiny Trendz for your little one's journey!
            </p>
        </div>
    `;
    res.send(createHtml(req, 'About Us', content));
});

// Contact Us Page
webRouter.get('/contact', (req, res) => {
    const content = `
        <div class="max-w-4xl mx-auto bg-white p-10 rounded-xl shadow-xl">
            <h1 class="text-4xl font-bold text-pink-600 mb-6 text-center">Contact Us</h1>
            <p class="text-lg text-gray-700 mb-8 text-center">
                We'd love to hear from you! Whether you have a question about an order, a product, or just want to say hi, our team is ready to help.
            </p>
            
            <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                    <h2 class="text-2xl font-semibold text-pink-500 mb-4">Reach Out</h2>
                    <ul class="space-y-3 text-gray-700">
                        <li><strong class="font-medium">Email:</strong> support@tinytrendz.com</li>
                        <li><strong class="font-medium">Phone:</strong> (555) 123-4567</li>
                        <li><strong class="font-medium">Address:</strong> 123 Trendz Lane, Babyville, TR 90210</li>
                        <li><strong class="font-medium">Operating Hours:</strong> Mon-Fri, 9:00 AM - 5:00 PM (EST)</li>
                    </ul>
                </div>

                <div>
                    <h2 class="text-2xl font-semibold text-pink-500 mb-4">Send us a Message</h2>
                    <form onsubmit="alert('Message sent successfully (Demo only)!'); return false;" class="space-y-4">
                        <input type="text" placeholder="Your Name" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500">
                        <input type="email" placeholder="Your Email" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500">
                        <textarea rows="4" placeholder="Your Message" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500"></textarea>
                        <button type="submit" class="w-full bg-pink-500 text-white font-bold py-3 rounded-lg hover:bg-pink-600 transition duration-150">
                            Send Message
                        </button>
                    </form>
                </div>
            </div>
        </div>
    `;
    res.send(createHtml(req, 'Contact Us', content));
});

// Login Page
webRouter.get('/login', (req, res) => {
    // ➡️ ADDED: Check if the user was redirected from checkout
    const checkoutRequired = req.query.checkout_required === 'true';

    let alertMessage = '';
    if (checkoutRequired) {
        alertMessage = `
            <div class="bg-pink-100 border-l-4 border-pink-500 text-pink-700 p-4 mb-6 rounded-lg shadow-inner" role="alert">
                <p class="font-bold">Checkout Requires Login</p>
                <p>Please log in or create an account to securely place your order.</p>
            </div>
        `;
    }
    
    const content = `
        <div class="max-w-md mx-auto bg-white p-8 rounded-xl shadow-lg">
            <h1 class="text-3xl font-bold text-pink-600 mb-6 text-center">Login to Tiny Trendz</h1>
            
            ${alertMessage} 

            <form id="login-form">
                <div class="mb-4">
                    <label for="username" class="block text-gray-700 font-medium mb-2">Username</label>
                    <input type="text" id="username" name="username" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500">
                </div>
                <div class="mb-6">
                    <label for="password" class="block text-gray-700 font-medium mb-2">Password</label>
                    <input type="password" id="password" name="password" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500">
                </div>
                <button type="submit" class="w-full bg-pink-500 text-white font-bold py-3 rounded-lg text-xl hover:bg-pink-600 transition duration-150 shadow-md">
                    Login
                </button>
            </form>
            <p id="auth-message" class="mt-4 text-center font-medium"></p>
        </div>
    `;
    res.send(createHtml(req, 'Login', content));
});

// Register Page
webRouter.get('/register', (req, res) => {
    // ➡️ ADDED: Check if the user was redirected from checkout to potentially show an alert here too
    const checkoutRequired = req.query.checkout_required === 'true';

    let alertMessage = '';
    if (checkoutRequired) {
        alertMessage = `
            <div class="bg-pink-100 border-l-4 border-pink-500 text-pink-700 p-4 mb-6 rounded-lg shadow-inner" role="alert">
                <p class="font-bold">Complete Checkout</p>
                <p>Please register a new account to securely place your order.</p>
            </div>
        `;
    }

    const content = `
        <div class="max-w-md mx-auto bg-white p-8 rounded-xl shadow-lg">
            <h1 class="text-3xl font-bold text-pink-600 mb-6 text-center">Create Account</h1>
            
            ${alertMessage}
            
            <form id="register-form">
                <div class="mb-4">
                    <label for="username" class="block text-gray-700 font-medium mb-2">Username</label>
                    <input type="text" id="username" name="username" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500">
                </div>
                <div class="mb-6">
                    <label for="password" class="block text-gray-700 font-medium mb-2">Password</label>
                    <input type="password" id="password" name="password" required class="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500">
                </div>
                <button type="submit" class="w-full bg-pink-500 text-white font-bold py-3 rounded-lg text-xl hover:bg-pink-600 transition duration-150 shadow-md">
                    Register
                </button>
            </form>
            <p id="auth-message" class="mt-4 text-center font-medium"></p>
        </div>
    `;
    res.send(createHtml(req, 'Register', content));
});

webRouter.get('/logout', (req, res) => {
    res.setHeader('Set-Cookie', [
        'userId=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/',
        'isLoggedIn=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/'
    ]);
    res.redirect('/');
});


// REMOVED: ALL /admin routes were here.

// Apply all defined web routes
app.use(webRouter);


// --- 404 Fallback Route ---
// This must be the last route defined. It catches all requests 
// that didn't match any preceding route (/, /product/:id, /cart, etc.).
app.use((req, res) => {
    // Set the status to 404 Not Found
    res.status(404);

    const content = `
        <div class="max-w-xl mx-auto text-center py-20">
            <h1 class="text-9xl font-extrabold text-pink-500 mb-4">404</h1>
            <h2 class="text-3xl font-bold text-gray-800 mb-6">Oops! Page Not Found</h2>
            <p class="text-lg text-gray-600 mb-8">
                We looked everywhere, but it seems the page you were looking for has either moved or doesn't exist.
            </p>
            <p class="text-xl font-medium text-pink-600 mb-10">
                Don't worry, you can always go back home!
            </p>
            <a href="/" class="inline-block bg-pink-500 text-white font-bold py-3 px-8 rounded-lg text-xl hover:bg-pink-600 transition duration-150 shadow-lg">
                Go to Homepage
            </a>
            
            <div class="mt-12 p-4 bg-gray-100 rounded-lg text-sm text-gray-500">
                <p>The URL requested was: <strong>${req.originalUrl}</strong></p>
            </div>
        </div>
    `;

    // Send the custom HTML page with a 404 status
    res.send(createHtml(req, '404 Not Found', content));
});


// Start the server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});