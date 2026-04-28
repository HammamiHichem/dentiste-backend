const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

// --- CONNEXION À MYSQL (VERSION STABLE AVEC POOL) ---
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10, // Permet jusqu'à 10 connexions simultanées
  queueLimit: 0,
});

// Test de la connexion au démarrage
db.getConnection((err, connection) => {
  if (err) {
    console.error("❌ Erreur de connexion MySQL:", err);
  } else {
    console.log("✅ Connecté à la base de données MySQL (Pool) !");
    connection.release(); // On relâche la connexion après le test
  }
});

// =============================================================================
// ROUTES : UTILISATEURS & AUTHENTIFICATION
// =============================================================================

// INSCRIPTION PATIENT
app.post("/register", async (req, res) => {
  const { email, password, nom, prenom, telephone, adresse } = req.body;

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const userQuery =
      "INSERT INTO users (email, password, role) VALUES (?, ?, 'patient')";

    db.query(userQuery, [email, hashedPassword], (err, result) => {
      if (err)
        return res
          .status(500)
          .json({ error: "Email déjà utilisé ou erreur serveur" });

      const userId = result.insertId;
      const patientQuery =
        "INSERT INTO patients (user_id, nom, prenom, telephone, adresse) VALUES (?, ?, ?, ?, ?)";

      db.query(
        patientQuery,
        [userId, nom, prenom, telephone, adresse],
        (err2) => {
          if (err2)
            return res
              .status(500)
              .json({ error: "Erreur lors de la création du profil patient" });
          res.status(201).json({ message: "Patient enregistré avec succès !" });
        },
      );
    });
  } catch (error) {
    res.status(500).json({ error: "Erreur interne" });
  }
});

// CONNEXION
app.post("/login", (req, res) => {
  const { email, password } = req.body;
  const query = "SELECT * FROM users WHERE email = ?";

  db.query(query, [email], async (err, results) => {
    if (err || results.length === 0) {
      return res.status(401).json({ error: "Utilisateur non trouvé" });
    }
    const user = results[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (isMatch) {
      res.json({ message: "Succès !", userId: user.id, role: user.role });
    } else {
      res.status(401).json({ error: "Mot de passe incorrect" });
    }
  });
});

// =============================================================================
// ROUTES : STOCK
// =============================================================================

app.get("/stock", (req, res) => {
  db.query("SELECT * FROM produits", (err, results) => {
    if (err) return res.status(500).json({ error: "Erreur stock" });
    res.json(results);
  });
});

app.post("/stock", (req, res) => {
  const { nom_produit, quantite_actuelle, seuil_minimum, unite } = req.body;
  if (!nom_produit)
    return res.status(400).json({ error: "Le nom du produit est obligatoire" });

  const query =
    "INSERT INTO produits (nom_produit, quantite_actuelle, seuil_minimum, unite) VALUES (?, ?, ?, ?)";
  db.query(
    query,
    [nom_produit, quantite_actuelle, seuil_minimum, unite],
    (err, result) => {
      if (err)
        return res
          .status(500)
          .json({ error: "Erreur serveur lors de l'ajout" });
      res.status(201).json({
        message: "Produit ajouté avec succès !",
        productId: result.insertId,
      });
    },
  );
});

app.put("/stock/:id", (req, res) => {
  const id = req.params.id;
  const { nom_produit, quantite_actuelle, seuil_minimum, unite } = req.body;
  const query =
    "UPDATE produits SET nom_produit = ?, quantite_actuelle = ?, seuil_minimum = ?, unite = ? WHERE id = ?";

  db.query(
    query,
    [nom_produit, quantite_actuelle, seuil_minimum, unite, id],
    (err, result) => {
      if (err)
        return res.status(500).json({ error: "Erreur lors de la mise à jour" });
      res.json({ message: "Produit mis à jour avec succès !" });
    },
  );
});

app.delete("/stock/:id", (req, res) => {
  const id = req.params.id;
  db.query("DELETE FROM produits WHERE id = ?", [id], (err, result) => {
    if (err) return res.status(500).json({ error: "Erreur suppression" });
    res.json({ message: "Produit supprimé avec succès !" });
  });
});

// =============================================================================
// ROUTES : RENDEZ-VOUS
// =============================================================================

// RÉCUPÉRER TOUS LES RDV (Dentiste)
app.get("/rendezvous", (req, res) => {
  const query = `
    SELECT rv.*, p.nom, p.prenom 
    FROM rendez_vous rv 
    LEFT JOIN patients p ON rv.patient_id = p.id 
    ORDER BY rv.date_heure ASC`;

  db.query(query, (err, results) => {
    if (err) return res.status(500).json({ error: "Erreur serveur" });
    res.json(results);
  });
});

// PRENDRE UN RENDEZ-VOUS
app.post("/rendezvous", (req, res) => {
  const { patient_id, date_heure, motif } = req.body;
  const findPatientQuery = "SELECT id FROM patients WHERE user_id = ?";

  db.query(findPatientQuery, [patient_id], (err, patientResult) => {
    if (err || patientResult.length === 0) {
      return res.status(404).json({ error: "Profil patient non trouvé" });
    }

    const realPatientId = patientResult[0].id;
    const checkQuery = "SELECT * FROM rendez_vous WHERE date_heure = ?";

    db.query(checkQuery, [date_heure], (err, results) => {
      if (results && results.length > 0) {
        return res.status(400).json({ error: "Ce créneau est déjà occupé !" });
      }

      const insertQuery =
        "INSERT INTO rendez_vous (patient_id, date_heure, motif) VALUES (?, ?, ?)";
      db.query(
        insertQuery,
        [realPatientId, date_heure, motif],
        (err2, result) => {
          if (err2)
            return res
              .status(500)
              .json({ error: "Erreur lors de l'insertion" });
          res.json({ message: "Rendez-vous confirmé !" });
        },
      );
    });
  });
});

app.delete("/rendezvous/:id", (req, res) => {
  db.query(
    "DELETE FROM rendez_vous WHERE id = ?",
    [req.params.id],
    (err, result) => {
      if (err) return res.status(500).json({ error: "Erreur suppression" });
      res.json({ message: "Rendez-vous annulé !" });
    },
  );
});

// MODIFIER UN RDV (Version complète et stable)
app.put("/rendezvous/:id", (req, res) => {
  const id = req.params.id;
  // On récupère tout ce qui est envoyé dans le corps de la requête
  const { date_heure, motif, statut } = req.body;

  // On utilise une requête qui met à jour les 3 champs
  // Note : On s'assure que les 3 variables sont présentes dans le tableau [ ... ]
  const query =
    "UPDATE rendez_vous SET date_heure = ?, motif = ?, statut = ? WHERE id = ?";

  db.query(query, [date_heure, motif, statut, id], (err, result) => {
    if (err) {
      console.error("❌ Erreur SQL lors de la modification du RDV:", err);
      return res.status(500).json({
        error: "Erreur serveur lors de la modification",
        details: err.message,
      });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Rendez-vous non trouvé" });
    }

    res.json({ message: "Rendez-vous mis à jour avec succès !" });
  });
});

// 2. AJOUTER UN SUIVI (Directement via patient_id)
app.post("/rendezvous/direct", (req, res) => {
  const { patient_id, date_heure, motif } = req.body;

  // On vérifie si le créneau est pris
  const checkQuery = "SELECT * FROM rendez_vous WHERE date_heure = ?";
  db.query(checkQuery, [date_heure], (err, results) => {
    if (results && results.length > 0) {
      return res.status(400).json({ error: "Ce créneau est déjà occupé !" });
    }

    const insertQuery =
      "INSERT INTO rendez_vous (patient_id, date_heure, motif, statut) VALUES (?, ?, ?, 'confirmé')";
    db.query(insertQuery, [patient_id, date_heure, motif], (err2, result) => {
      if (err2)
        return res.status(500).json({ error: "Erreur lors de l'ajout" });
      res.json({ message: "Nouveau rendez-vous de suivi ajouté !" });
    });
  });
});

app.get("/rendezvous/patient/:id", (req, res) => {
  // On utilise une jointure pour être sûr que l'ID envoyé est le user_id et non le patient_id
  const query = `SELECT rv.* FROM rendez_vous rv JOIN patients p ON rv.patient_id = p.id WHERE p.user_id = ?`;
  db.query(query, [req.params.id], (err, results) => {
    if (err) return res.status(500).json({ error: "Erreur" });
    res.json(results);
  });
});

app.get("/patient/:id", (req, res) => {
  db.query(
    "SELECT * FROM patients WHERE id = ?",
    [req.params.id],
    (err, results) => {
      if (err || results.length === 0)
        return res.status(404).json({ error: "Patient non trouvé" });
      res.json(results[0]);
    },
  );
});

// =============================================================================
// ROUTES : GESTION DES PATIENTS (Pour le Dentiste)
// =============================================================================

// 1. RÉCUPÉRER TOUS LES PATIENTS (avec leur email)
app.get("/patients", (req, res) => {
  const query = `
    SELECT p.*, u.email 
    FROM patients p 
    LEFT JOIN users u ON p.user_id = u.id`;

  db.query(query, (err, results) => {
    if (err)
      return res
        .status(500)
        .json({ error: "Erreur lors de la récupération des patients" });
    res.json(results);
  });
});

// 2. MODIFIER UN PATIENT (Téléphone, Adresse, etc.)
app.put("/patients/:id", (req, res) => {
  const id = req.params.id;
  const { telephone, adresse, nom, prenom } = req.body;

  const query =
    "UPDATE patients SET telephone = ?, adresse = ?, nom = ?, prenom = ? WHERE id = ?";

  db.query(query, [telephone, adresse, nom, prenom, id], (err, result) => {
    if (err)
      return res
        .status(500)
        .json({ error: "Erreur lors de la modification du patient" });
    res.json({ message: "Informations du patient mises à jour !" });
  });
});

// 3. SUPPRIMER UN PATIENT (Et son compte utilisateur)
app.delete("/patients/:id", (req, res) => {
  const patientId = req.params.id;

  // On récupère d'abord le user_id pour pouvoir supprimer le compte utilisateur aussi
  db.query(
    "SELECT user_id FROM patients WHERE id = ?",
    [patientId],
    (err, results) => {
      if (err || results.length === 0)
        return res.status(404).json({ error: "Patient non trouvé" });

      const userId = results[0].user_id;

      // On supprime le patient, puis l'utilisateur
      db.query(
        "DELETE FROM patients WHERE id = ?",
        [patientId],
        (err2, result2) => {
          if (err2)
            return res
              .status(500)
              .json({ error: "Erreur lors de la suppression du profil" });

          db.query(
            "DELETE FROM users WHERE id = ?",
            [userId],
            (err3, result3) => {
              if (err3)
                return res
                  .status(500)
                  .json({ error: "Erreur lors de la suppression du compte" });
              res.json({
                message: "Patient et son compte supprimés avec succès !",
              });
            },
          );
        },
      );
    },
  );
});

// =============================================================================
// ROUTE : STATISTIQUES DU TABLEAU DE BORD
// =============================================================================

app.get("/dashboard/stats", (req, res) => {
  // 1. Compter les RDV d'aujourd'hui
  const rdvQuery =
    "SELECT COUNT(*) as count FROM rendez_vous WHERE DATE(date_heure) = CURDATE()";

  // 2. Compter le nombre total de patients (ou nouveaux si tu as une colonne date)
  const patientQuery = "SELECT COUNT(*) as count FROM patients";

  // 3. Compter les produits dont la quantité est inférieure ou égale au seuil
  const stockQuery =
    "SELECT COUNT(*) as count FROM produits WHERE quantite_actuelle <= seuil_minimum";

  // On exécute les 3 requêtes
  db.query(rdvQuery, (err1, resRdv) => {
    if (err1) return res.status(500).json({ error: "Erreur stats RDV" });

    db.query(patientQuery, (err2, resPat) => {
      if (err2) return res.status(500).json({ error: "Erreur stats Patients" });

      db.query(stockQuery, (err3, resStock) => {
        if (err3) return res.status(500).json({ error: "Erreur stats Stock" });

        // On renvoie tout dans un seul objet JSON
        res.json({
          rdvToday: resRdv[0].count,
          totalPatients: resPat[0].count,
          stockAlerts: resStock[0].count,
        });
      });
    });
  });
});

// --- LANCEMENT DU SERVEUR (À LA FIN) ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Serveur lancé sur http://localhost:${PORT}`);
});
