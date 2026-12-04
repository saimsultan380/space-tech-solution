# 🎯 Face Authentication - Quick Start

Get face recognition login working in 3 easy steps!

## Step 1: Run Database Migration

Go to Supabase SQL Editor and run:
```sql
-- File: supabase/migrations/060_face_recognition.sql
```

Or via CLI:
```bash
supabase db push
```

## Step 2: Download Face Recognition Models

Run this command:
```bash
npm run download-face-models
```

This will download all required AI models to `public/models/`

## Step 3: Add Service Role Key

Add to your `.env.local`:
```bash
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
```

Get this from: Supabase Dashboard → Settings → API → service_role

## Step 4: Restart Server

```bash
npm run dev
```

## 🎉 That's It! Now Test:

### Register Your Face:
1. Login normally (email/password)
2. Go to **Settings** → **Face Auth** tab
3. Click "Register Face"
4. Allow camera access
5. Capture your face

### Login with Face:
1. Visit: `http://localhost:3000/face-login`
2. Enter your email
3. Look at camera
4. Click "Authenticate"
5. You're in! 🚀

## 📱 Features

- ✅ Works like phone face unlock
- ✅ Secure 128-point face descriptor
- ✅ No images stored (privacy-first)
- ✅ Authentication logging
- ✅ Remove/re-register anytime
- ✅ Works in Settings & dedicated login page

## 🔧 Troubleshooting

**Models not loading?**
- Check `public/models/` folder has 10 files
- Clear browser cache
- Check browser console for errors

**Camera not working?**
- Must be on HTTPS (or localhost)
- Grant camera permissions
- Try different browser

**Face not recognized?**
- Use good lighting
- Face camera directly
- Try re-registering

## 📚 Full Documentation

See: `FACE_AUTH_SETUP_GUIDE.md` for complete details

## 🎨 Add Face Login Button to Main Login Page

In your login form, add:
```tsx
import { Scan } from "@/components/ui/icons";
import Link from "next/link";

<Link href="/face-login">
  <Button variant="outline" className="w-full">
    <Scan className="mr-2 h-4 w-4" />
    Login with Face
  </Button>
</Link>
```

---

**Need Help?** Check browser console for detailed error messages.
