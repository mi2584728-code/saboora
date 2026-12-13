# صورة صغيرة لتشغيل «سبورة» في أي مكان بخطوة واحدة
# الاستخدام: docker build -t saboora . && docker run -p 3000:3000 saboora
FROM node:22-alpine

WORKDIR /app

# بننسخ ملفات الحزم الأول عشان الكاش يشتغل صح
COPY package.json ./
RUN npm install --omit=dev || true

COPY . .

ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
