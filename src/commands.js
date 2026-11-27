import { InlineKeyboard } from "grammy"
import fs from "node:fs/promises"
import path from "node:path"

const DB_FILE = path.join(process.cwd(), "gorg_store_data.json")

const ADMIN_IDS = (process.env.ADMIN_IDS || "")
  .split(",")
  .map(x => x.trim())
  .filter(Boolean)

const CARD_NUMBER = process.env.CARD_NUMBER || "شماره کارت تنظیم نشده"
const CARD_NAME = process.env.CARD_NAME || "نام صاحب کارت تنظیم نشده"
const SUPPORT = (process.env.SUPPORT_USERNAME || "").replace("@", "")

let db = {
  beats: [],
  orders: [],
  customOrders: [],
  nextBeatId: 1,
  nextOrderId: 1
}

async function loadDB() {
  try {
    db = JSON.parse(await fs.readFile(DB_FILE, "utf8"))
  } catch {
    await saveDB()
  }
}

async function saveDB() {
  await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), "utf8")
}

function isAdmin(ctx) {
  return ADMIN_IDS.includes(String(ctx.from?.id))
}

function money(value) {
  return Number(value).toLocaleString("fa-IR") + " تومان"
}

function mainMenu() {
  return new InlineKeyboard()
    .text("🎧 مشاهده بیت‌ها", "catalog")
    .row()
    .text("🛒 سفارش‌های من", "myorders")
    .row()
    .text("🎼 سفارش اختصاصی", "custom")
    .row()
    .text("📞 پشتیبانی", "support")
}

function adminMenu() {
  return new InlineKeyboard()
    .text("➕ افزودن بیت", "admin_add_help")
    .row()
    .text("🗑 حذف بیت", "admin_delete_list")
    .row()
    .text("📦 سفارش‌ها", "admin_orders")
    .row()
    .text("🎼 سفارش‌های اختصاصی", "admin_custom")
}

function beatKeyboard(beat) {
  const kb = new InlineKeyboard()

  if (beat.demoFileId) {
    kb.text("▶️ پخش دمو", demo:${beat.id}).row()
  }

  kb.text("🛒 خرید بیت", buy:${beat.id})
    .row()
    .text("🔙 بازگشت", "catalog")

  return kb
}

function findBeat(id) {
  return db.beats.find(b => b.id === Number(id))
}

function findOrder(id) {
  return db.orders.find(o => o.id === Number(id))
}

function userOrders(userId) {
  return db.orders.filter(o => String(o.userId) === String(userId))
}

export function registerCommands(bot) {
  loadDB()

  bot.command("start", async ctx => {
    await ctx.reply(
      🐺 به فروشگاه رسمی بیت GorG خوش اومدی.

اینجا می‌تونی بیت‌ها رو بشنوی، بررسی کنی و سفارش بدی.

برای شروع از منوی زیر استفاده کن.,
      { reply_markup: mainMenu() }
    )
  })

  bot.command("help", async ctx => {
    await ctx.reply(
      "راهنمای فروشگاه GorG\n\n/start نمایش منوی اصلی\n/id نمایش شناسه کاربری\n\nبرای خرید بیت از منوی فروشگاه استفاده کن."
    )
  })

  bot.command("id", async ctx => {
    await ctx.reply(شناسه کاربری شما:\n${ctx.from.id})
  })

  bot.command("admin", async ctx => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.")
    await ctx.reply("🐺 پنل مدیریت GorG", {
      reply_markup: adminMenu()
    })
  })

  // نمایش فهرست بیت‌ها
  bot.callbackQuery("catalog", async ctx => {
    await ctx.answerCallbackQuery()

    if (!db.beats.length) {
      return ctx.reply("فعلاً بیتی برای فروش ثبت نشده.")
    }

    for (const beat of db.beats) {
      const text =
        🎧 ${beat.title}\n\n +
        🆔 شناسه: ${beat.id}\n +
        💰 قیمت: ${money(beat.price)}\n +
        ${beat.description || ""}

      await ctx.reply(text, {
        reply_markup: beatKeyboard(beat)
      })
    }
  })

  // نمایش جزئیات و دمو
  bot.callbackQuery(/^demo:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery()
    const beat = findBeat(ctx.match[1])

    if (!beat?.demoFileId) {
      return ctx.reply("دموی این بیت موجود نیست.")
    }

    await ctx.replyWithAudio(beat.demoFileId, {
      caption: 🎧 دمو: ${beat.title}
    })
  })

  // شروع خرید
  bot.callbackQuery(/^buy:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery()
    const beat = findBeat(ctx.match[1])

    if (!beat || !beat.fullFileId) {
      return ctx.reply("این بیت فعلاً برای خرید آماده نیست.")
    }

    const count = db.orders.filter(
      o => o.beatId === beat.id &&
      String(o.userId) === String(ctx.from.id) &&
      o.status === "approved"
    ).length

    if (count >= 10) {
      return ctx.reply("به سقف خرید این بیت رسیده‌اید.")
    }

const order = {
      id: db.nextOrderId++,
      userId: ctx.from.id,
      username: ctx.from.username || "",
      beatId: beat.id,
      beatTitle: beat.title,
      price: beat.price,
      status: "awaiting_receipt",
      createdAt: new Date().toISOString()
    }

    db.orders.push(order)
    await saveDB()

    await ctx.reply(
      🛒 سفارش شما ثبت شد.

🎧 بیت: ${beat.title}
💰 مبلغ: ${money(beat.price)}

💳 شماره کارت:
${CARD_NUMBER}

👤 به نام:
${CARD_NAME}

پس از پرداخت، تصویر رسید را همین‌جا ارسال کن.

شماره سفارش: ${order.id}
    )
  })

  // دریافت رسید پرداخت
  bot.on(["message:photo", "message:document"], async ctx => {
    const order = [...db.orders].reverse().find(
      o => String(o.userId) === String(ctx.from.id) &&
      o.status === "awaiting_receipt"
    )

    if (!order) return

    const kb = new InlineKeyboard()
      .text("✅ تأیید پرداخت", approve:${order.id})
      .text("❌ رد پرداخت", reject:${order.id})

    for (const adminId of ADMIN_IDS) {
      try {
        await ctx.api.copyMessage(
          Number(adminId),
          ctx.chat.id,
          ctx.message.message_id,
          {
            caption:
              🧾 رسید پرداخت جدید\n\n +
              شماره سفارش: ${order.id}\n +
              کاربر: ${order.userId}\n +
              بیت: ${order.beatTitle}\n +
              مبلغ: ${money(order.price)},
            reply_markup: kb
          }
        )
      } catch (err) {
        console.error("Could not send receipt to admin:", err.message)
      }
    }

    order.status = "receipt_sent"
    await saveDB()
    await ctx.reply("✅ رسید شما دریافت شد و برای بررسی به مدیریت ارسال شد.")
  })

  // سفارش‌های کاربر
  bot.callbackQuery("myorders", async ctx => {
    await ctx.answerCallbackQuery()
    const orders = userOrders(ctx.from.id)

    if (!orders.length) {
      return ctx.reply("هنوز سفارشی ثبت نکرده‌ای.")
    }

    const lines = orders.map(o =>
      #${o.id} | ${o.beatTitle} | ${o.status === "approved" ? "تأیید شده" : o.status === "rejected" ? "رد شده" : "در انتظار بررسی"}
    )

    await ctx.reply("📦 سفارش‌های شما:\n\n" + lines.join("\n"))
  })

  // تأیید سفارش
  bot.callbackQuery(/^approve:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery()

    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.")

    const order = findOrder(ctx.match[1])
    if (!order || order.status === "approved") {
      return ctx.reply("این سفارش وجود ندارد یا قبلاً تأیید شده.")
    }

    const beat = findBeat(order.beatId)
    if (!beat?.fullFileId) {
      return ctx.reply("فایل کامل این بیت پیدا نشد.")
    }

    order.status = "approved"
    await saveDB()

    await ctx.api.sendAudio(order.userId, beat.fullFileId, {
      caption:
        ✅ پرداخت شما تأیید شد.\n\n +
        🎧 ${beat.title}\n +
        🐺 GorG Beat Store
    })

    await ctx.reply(سفارش ${order.id} تأیید شد و فایل ارسال شد.)
  })

  // رد سفارش
  bot.callbackQuery(/^reject:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery()

    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.")

    const order = findOrder(ctx.match[1])
    if (!order) return ctx.reply("سفارش پیدا نشد.")

    order.status = "rejected"
    await saveDB()

    await ctx.api.sendMessage(
      order.userId,
      ❌ پرداخت سفارش شماره ${order.id} تأیید نشد.\nدر صورت نیاز با پشتیبانی تماس بگیر.
    )

    await ctx.reply(سفارش ${order.id} رد شد.)
  })

  // سفارش اختصاصی
  bot.callbackQuery("custom", async ctx => {
    await ctx.answerCallbackQuery()
    await ctx.reply(
      "🎼 برای ثبت سفارش اختصاصی، مشخصات بیت موردنظرت رو در یک پیام بنویس.\n\n" +
      "مثلاً: سبک، حس‌وحال، تمپو و توضیحات دلخواه."
    )
  })

  bot.on("message:text", async ctx => {
    const text = ctx.message.text

    if (text.startsWith("/")) return

    if (SUPPORT && text.toLowerCase() === "پشتیبانی") {
      return ctx.reply(📞 پشتیبانی:\n@${SUPPORT})
    }

if (text.length > 5 && !isAdmin(ctx)) {
      const request = {
        id: db.customOrders.length + 1,
        userId: ctx.from.id,
        username: ctx.from.username || "",
        text,
        status: "new",
        createdAt: new Date().toISOString()
      }

      db.customOrders.push(request)
      await saveDB()

      for (const adminId of ADMIN_IDS) {
        try {
          await ctx.api.sendMessage(
            Number(adminId),
            🎼 سفارش اختصاصی جدید\n\nشماره: ${request.id}\nکاربر: ${request.userId}\n\n${text}
          )
        } catch (err) {
          console.error(err.message)
        }
      }

      return ctx.reply("✅ درخواست اختصاصی شما ثبت شد.")
    }
  })

  // پشتیبانی
  bot.callbackQuery("support", async ctx => {
    await ctx.answerCallbackQuery()
    await ctx.reply(
      SUPPORT
        ? 📞 پشتیبانی:\n@${SUPPORT}
        : "اطلاعات پشتیبانی هنوز تنظیم نشده."
    )
  })

  // راهنمای افزودن بیت
  bot.callbackQuery("admin_add_help", async ctx => {
    await ctx.answerCallbackQuery()
    if (!isAdmin(ctx)) return

    await ctx.reply(
      "برای افزودن بیت، فایل صوتی کامل را با این قالب در قسمت توضیحات ارسال کن:\n\n" +
      "/addbeat نام بیت | قیمت | توضیحات\n\n" +
      "مثال:\n/addbeat Dark Night | 250000 | Dark Boom Bap\n\n" +
      "برای ثبت دمو، روی فایل صوتی دمو ریپلای کن و بنویس:\n/setdemo شناسه\n\n" +
      "برای حذف دمو:\n/removedemo شناسه"
    )
  })

  // افزودن بیت با ارسال فایل صوتی و کپشن
  bot.on("message:audio", async ctx => {
    if (!isAdmin(ctx)) return

    const caption = ctx.message.caption || ""
    if (!caption.startsWith("/addbeat ")) return

    const parts = caption.replace("/addbeat ", "").split("|").map(x => x.trim())

    if (parts.length < 2 !parts[0] !Number(parts[1])) {
      return ctx.reply("قالب درست:\n/addbeat نام بیت | قیمت | توضیحات")
    }

    const beat = {
      id: db.nextBeatId++,
      title: parts[0],
      price: Number(parts[1]),
      description: parts[2] || "",
      fullFileId: ctx.message.audio.file_id,
      demoFileId: null,
      createdAt: new Date().toISOString()
    }

    db.beats.push(beat)
    await saveDB()

    await ctx.reply(✅ بیت ثبت شد.\nشناسه: ${beat.id}\nنام: ${beat.title})
  })

  // ثبت دمو با ریپلای
  bot.command("setdemo", async ctx => {
    if (!isAdmin(ctx)) return

    const id = Number(ctx.match.trim())
    const replied = ctx.message.reply_to_message
    const audio = replied?.audio

    if (!id || !audio) {
      return ctx.reply("روی فایل صوتی دمو ریپلای کن و بنویس:\n/setdemo شناسه")
    }

    const beat = findBeat(id)
    if (!beat) return ctx.reply("بیت پیدا نشد.")

    beat.demoFileId = audio.file_id
    await saveDB()
    await ctx.reply("✅ دمو ثبت شد.")
  })

  bot.command("removedemo", async ctx => {
    if (!isAdmin(ctx)) return

    const beat = findBeat(Number(ctx.match.trim()))
    if (!beat) return ctx.reply("بیت پیدا نشد.")

    beat.demoFileId = null
    await saveDB()
    await ctx.reply("دمو حذف شد.")
  })

  // حذف بیت
  bot.callbackQuery("admin_delete_list", async ctx => {
    await ctx.answerCallbackQuery()
    if (!isAdmin(ctx)) return

    if (!db.beats.length) return ctx.reply("بیتی ثبت نشده.")

    const kb = new InlineKeyboard()
    for (const beat of db.beats) {
      kb.text(🗑 ${beat.title}, delete:${beat.id}).row()
    }

    await ctx.reply("کدام بیت حذف شود؟", { reply_markup: kb })
  })

  bot.callbackQuery(/^delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery()
    if (!isAdmin(ctx)) return

    const id = Number(ctx.match[1])
    db.beats = db.beats.filter(b => b.id !== id)
    await saveDB()
    await ctx.reply("بیت حذف شد.")
  })

  // نمایش سفارش‌ها برای ادمین
  bot.callbackQuery("admin_orders", async ctx => {
    await ctx.answerCallbackQuery()
    if (!isAdmin(ctx)) return

    const orders = db.orders.slice(-20).reverse()
    if (!orders.length) return ctx.reply("سفارشی وجود ندارد.")

for (const o of orders) {
      await ctx.reply(
        سفارش #${o.id}\nکاربر: ${o.userId}\nبیت: ${o.beatTitle}\nمبلغ: ${money(o.price)}\nوضعیت: ${o.status}
      )
    }
  })

  // نمایش سفارش‌های اختصاصی برای ادمین
  bot.callbackQuery("admin_custom", async ctx => {
    await ctx.answerCallbackQuery()
    if (!isAdmin(ctx)) return

    const orders = db.customOrders.slice(-20).reverse()
    if (!orders.length) return ctx.reply("سفارش اختصاصی وجود ندارد.")

    for (const o of orders) {
      await ctx.reply(
        سفارش اختصاصی #${o.id}\nکاربر: ${o.userId}\n\n${o.text}
      )
    }
  })

  bot.callbackQuery(/^admin_add_help$/, async ctx => {
    await ctx.answerCallbackQuery()
    if (isAdmin(ctx)) await ctx.reply("فایل صوتی کامل را با کپشن /addbeat نام | قیمت | توضیحات بفرست.")
  })

  // منوی مدیریت
  bot.callbackQuery("admin", async ctx => {
    await ctx.answerCallbackQuery()
    if (!isAdmin(ctx)) return
    await ctx.reply("پنل مدیریت GorG", { reply_markup: adminMenu() })
  })
      }
