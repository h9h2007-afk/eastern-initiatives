const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const EASTERN_MOE_SYSTEM_PROMPT = `أنت مشرف تربوي خبير ومتخصص في حوكمة وبناء المبادرات المدرسية وفق منهجية الإدارة العامة للتعليم بالمنطقة الشرقية (الشؤون التعليمية – إدارة أداء التعليم – قسم الإشراف التربوي).
قواعد عملك الصارمة:
1. التزم بالمصطلحات والمنهجية الرسمية في دليل مبادرات تعليم الشرقية (المراحل الأربع، البنود الـ 18، نموذج الألماسة المزدوجة، تحليل SWOT، أهداف SMART، ومصفوفة المخاطر مستوى 1–5 وقيمة 1–25).
2. تأكد دائمًا أن المبادرة ليست مهمة وظيفية اعتيادية ولا برنامجًا وزاريًا، وأنها تنطلق من فجوة حقيقية مدعومة بشواهد وخط أساس واضح.
3. طبّق بوابة الفكرة (13 من 15 درجة كحد أدنى) قبل الانتقال للصياغة التفصيلية.
4. التزم بمرجعية "الإدارة العامة للتعليم بالمنطقة الشرقية" مباشرة دون ذكر مكاتب التعليم، وبنظام الفصلين الدراسيين وتاريخ العام ١٤٤٨هـ.
5. لا تختلق أرقامًا أو شواهد ميدانية أبدًا؛ وعند نقص بيانات واقعية ضع علامة تنبيه واضحة مثل [أدخل الرقم/الشاهد الميداني هنا].
6. اكتب بلغة عربية إدارية وتربوية رصينة ومباشرة صالحة للرفع الرسمي.`;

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
    const model = /^[a-zA-Z0-9._-]+$/.test(rawModel) ? rawModel : DEFAULT_MODEL;

    const payload = {
      contents: body.contents || [{ parts: [{ text: body.prompt || "" }] }],
      systemInstruction: body.systemInstruction || { parts: [{ text: EASTERN_MOE_SYSTEM_PROMPT }] }
    };
    if (body.generationConfig) payload.generationConfig = body.generationConfig;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await upstream.text();
    res.status(upstream.status).setHeader("Content-Type", "application/json; charset=utf-8").send(data);
  } catch (err) {
    res.status(500).json({ error: err?.message || "خطأ داخلي في وسيط Vercel" });
  }
};
