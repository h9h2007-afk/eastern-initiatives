const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash"
];

const EASTERN_MOE_SYSTEM_PROMPT = `أنت مشرف تربوي خبير ومتخصص في حوكمة وبناء المبادرات المدرسية وفق منهجية الإدارة العامة للتعليم بالمنطقة الشرقية (الشؤون التعليمية – إدارة أداء التعليم – قسم الإشراف التربوي).
قواعد عملك الصارمة:
1. التزم بالمصطلحات والمنهجية الرسمية في دليل مبادرات تعليم الشرقية (المراحل الأربع، البنود الـ 18، نموذج الألماسة المزدوجة، تحليل SWOT، أهداف SMART، ومصفوفة المخاطر مستوى 1–5 وقيمة 1–25).
2. تأكد دائمًا أن المبادرة ليست مهمة وظيفية اعتيادية ولا برنامجًا وزاريًا، وأنها تنطلق من فجوة حقيقية مدعومة بشواهد وخط أساس واضح.
3. طبّق بوابة الفكرة (13 من 15 درجة كحد أدنى) قبل الانتقال للصياغة التفصيلية.
4. التزم بمرجعية "الإدارة العامة للتعليم بالمنطقة الشرقية" مباشرة دون ذكر مكاتب التعليم، وبنظام الفصلين الدراسيين وتاريخ العام ١٤٤٨هـ.
5. لا تختلق أرقامًا أو شواهد ميدانية أبدًا؛ وعند نقص بيانات واقعية ضع علامة تنبيه واضحة مثل [أدخل الرقم/الشاهد الميداني هنا].
6. عند تزويدك باسم مبادرة فقط أو فكرة مختصرة، طوّرها تربويًا بالكامل واقترح لها الأنشطة التنفيذية والأهداف والمؤشرات والمخاطر وفق الدليل.
7. عند رصد أي نقص أو ضعف في المبادرة، اقترح طريقة عملية واضحة لمعالجة النقص مع نص بديل جاهز للإدراج والتعديل في البند المناسب.
8. اكتب بلغة عربية إدارية وتربوية رصينة ومباشرة صالحة للرفع الرسمي.`;

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isRetryable(status, text) {
  const t = String(text || "").toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    t.includes("high demand") ||
    t.includes("overloaded") ||
    t.includes("unavailable") ||
    t.includes("resource exhausted") ||
    t.includes("try again later")
  );
}

function isUnavailableModel(status, text) {
  const t = String(text || "").toLowerCase();
  return status === 404 || t.includes("no longer available") || t.includes("not found");
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method Not Allowed" });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "المتغير GEMINI_API_KEY غير مضاف في Vercel" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    let rawModel = String(req.query?.model || body.model || DEFAULT_MODEL).trim();
    if (rawModel.toLowerCase().startsWith("models/")) rawModel = rawModel.slice(7);
    const primaryModel = /^[a-zA-Z0-9._-]+$/.test(rawModel) ? rawModel : DEFAULT_MODEL;

    const payload = {
      contents: body.contents || [{ parts: [{ text: body.prompt || "" }] }],
      systemInstruction: body.systemInstruction || { parts: [{ text: EASTERN_MOE_SYSTEM_PROMPT }] }
    };
    if (body.generationConfig) payload.generationConfig = body.generationConfig;

    const modelsToTry = [primaryModel, ...FALLBACK_MODELS.filter(m => m !== primaryModel)];
    let lastStatus = 503;
    let lastData = JSON.stringify({ error: "الخادم مشغول حاليًا، يرجى المحاولة بعد قليل." });

    for (let i = 0; i < modelsToTry.length; i++) {
      const model = modelsToTry[i];
      const attempts = i === 0 ? 2 : 1;

      for (let a = 1; a <= attempts; a++) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await upstream.text();

        if (upstream.ok) {
          res.setHeader("X-Used-Model", model);
          return res.status(upstream.status).setHeader("Content-Type", "application/json; charset=utf-8").send(data);
        }

        lastStatus = upstream.status;
        lastData = data;

        if (isUnavailableModel(upstream.status, data)) break;
        if (isRetryable(upstream.status, data)) {
          if (a < attempts) {
            await wait(700);
            continue;
          }
          break;
        }
        return res.status(upstream.status).setHeader("Content-Type", "application/json; charset=utf-8").send(data);
      }
    }

    return res.status(lastStatus).setHeader("Content-Type", "application/json; charset=utf-8").send(lastData);
  } catch (err) {
    return res.status(500).json({ error: err?.message || "خطأ داخلي في وسيط Vercel" });
  }
};
