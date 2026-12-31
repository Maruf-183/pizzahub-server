import nodemailer from "nodemailer";

export async function sendMail(to: string, subject: string, text: string) {
  const { EMAIL_USER: user, EMAIL_PASS: pass } = process.env;
  if (!user || !pass) return;
  try {
    const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    await transport.sendMail({ from: `PizzaHub <${user}>`, to, subject, text });
  } catch (error) {
    console.error("Email failed", error);
  }
}
