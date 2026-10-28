# Tiny Trendz - Simple E-Commerce App

Tiny Trendz is a simple e-commerce web app for baby products such as diapers, baby wipes, baby bottles, bodysuits, swaddles and toys. Users can register, log in, browse products, add items to a cart, and check out. It was built as a course project to practice building a full web application with Node.js.

## Features

- User registration and login
- Product listing and product detail pages
- Shopping cart
- Checkout and order confirmation page
- Data stored in JSON files (products, users, carts, orders)

## Tech Stack

- **Backend:** Node.js, Express (`server.js`)
- **Frontend:** EJS templates, HTML, CSS
- **Data storage:** JSON files
- **Images:** product photos in `public/images`

## Project Structure

```
Tiny-trendz-simple-ecommerce-app/
├── public/
│   └── images/            # Product images
├── views/
│   ├── index.ejs          # Home page / product list
│   ├── product-details.ejs
│   ├── cart.ejs
│   ├── checkout.ejs
│   ├── order-confirmed.ejs
│   ├── login.ejs
│   └── register.ejs
├── products.json          # Product data
├── users.json             # Registered users
├── carts.json             # Shopping carts
├── orders.json            # Placed orders
├── server.js              # Main server file
├── package.json
└── package-lock.json
```

## Installation

1. Clone the repository:

```bash
git clone https://github.com/shafa-SHF/Tiny-trendz-simple-ecommerce-app.git
cd Tiny-trendz-simple-ecommerce-app
```

2. Install the dependencies:

```bash
npm install
```

3. Start the server:

```bash
node server.js
```

4. Open your browser and go to `http://localhost:3000` (check `server.js` for the exact port).

## How to Use

1. Register a new account, then log in.
2. Browse the products on the home page and open a product to see its details.
3. Add products to your cart.
4. Go to checkout and place your order.
5. See the order confirmation page.



## Author

**shafa-SHF**
