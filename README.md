# Meesho Multi-Seller Order, Courier, State & Photo System (Supabase)

Ek multi-seller web app jahan **har Meesho seller apna alag account** bana kar **PC, Laptop aur Mobile sabhi devices** par apne orders, courier counts, state breakdown aur product photos sync kar sakta hai — real **Supabase PostgreSQL Tables** ke saath.

## Supabase Tables (Jo Banengi)
`supabase/schema.sql` chalane par Supabase Table Editor me ye 4 real SQL tables banti hain (strict Row Level Security ke saath):
- `sellers` — Store Name aur Email
- `products` — Meesho SKUs, Easy Nicknames, Rack/Bin, Aliases, aur Product Photos
- `batches` — Daily uploaded PDF batches aur summary counts
- `orders` — Har ek order (Order No, AWB, Courier, State, Payment Mode, Customer, Items, Packed status)
- Plus `meesho-pdfs` Storage bucket (optional cross-device PDF reprinting ke liye)

## Setup & Chalane Ka Tarika

1. [supabase.com/dashboard](https://supabase.com/dashboard) par ek naya free project banayein.
2. **SQL Editor -> New Query** me `supabase/schema.sql` ka code paste karke **Run** karein.
3. **Localhost par chalane ke liye:**
   - `Start Meesho System.bat` par double-click karein → `http://localhost:3456` khul jayega.
   - Screen par apna **Supabase Project URL** aur **Anon Key** (Project Settings → API) paste karein, ya `.env` me `VITE_SUPABASE_URL` aur `VITE_SUPABASE_ANON_KEY` daal kar `npm run build` chala dein!
