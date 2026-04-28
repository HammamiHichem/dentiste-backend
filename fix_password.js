const mysql = require("mysql2");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const db = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
});

async function updatePassword() {
  const email = "dentiste@gmail.com";
  const newPassword = "admin123"; // Le mot de passe que tu veux utiliser

  try {
    // Générer le vrai hash bcrypt
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    console.log("Nouveau hash généré :", hashedPassword);

    // Mettre à jour la base de données
    const query = "UPDATE users SET password = ? WHERE email = ?";
    db.query(query, [hashedPassword, email], (err, result) => {
      if (err) {
        console.error("❌ Erreur lors de la mise à jour :", err);
      } else {
        console.log(
          "✅ Le mot de passe du dentiste a été corrigé avec succès !",
        );
      }
      db.end();
    });
  } catch (error) {
    console.error("Erreur :", error);
    db.end();
  }
}

updatePassword();
