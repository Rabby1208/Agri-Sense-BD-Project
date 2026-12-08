
const db = require("../config/db");

// ==========================================
// GET PUBLIC MARKETPLACE LISTINGS
// ==========================================

exports.getListings = async (req, res) => {
    try {
        const { search, district } = req.query;

        let sql = `
            SELECT
                ml.id,
                ml.farmer_crop_id,
                ml.quantity,
                ml.available_quantity,
                ml.unit,
                ml.price_per_unit,
                ml.location,
                ml.description,
                ml.status,
                ml.created_at,
                c.crop_name,
                fp.district,
                fp.upazila
            FROM marketplace_listings ml
            INNER JOIN farmer_crops fc
                ON fc.id = ml.farmer_crop_id
            INNER JOIN crops c
                ON c.id = fc.crop_id
            INNER JOIN farmer_profiles fp
                ON fp.user_id = fc.farmer_id
            WHERE ml.status = 'ACTIVE'
              AND ml.available_quantity > 0
              AND fc.farming_status = 'HARVESTED'
        `;

        const params = [];

        if (search) {
            sql += " AND c.crop_name LIKE ?";
            params.push(`%${search}%`);
        }

        if (district) {
            sql += " AND fp.district = ?";
            params.push(district);
        }

        sql += " ORDER BY ml.created_at DESC";

        const [rows] = await db.execute(sql, params);

        return res.status(200).json({
            success: true,
            total: rows.length,
            listings: rows
        });

    } catch (error) {
        console.error("Marketplace listings error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load marketplace."
        });
    }
};

// ==========================================
// CREATE MARKETPLACE LISTING
// ==========================================

exports.createListing = async (req, res) => {
    try {
        const userId = Number(req.user.id);

        const {
            farmer_crop_id,
            quantity,
            unit,
            price_per_unit,
            location,
            description
        } = req.body;

        // DEBUG LOG
        console.log("========== MARKETPLACE DEBUG ==========");
        console.log({
            userId,
            farmer_crop_id,
            quantity,
            price_per_unit
        });
        console.log("=======================================");

        if (
            !Number.isInteger(userId) ||
            userId <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid authenticated user."
            });
        }

        if (
            !farmer_crop_id ||
            !quantity ||
            !price_per_unit
        ) {
            return res.status(400).json({
                success: false,
                message: "Crop, quantity and price are required."
            });
        }

        const cropId = Number(farmer_crop_id);
        const listingQuantity = Number(quantity);
        const price = Number(price_per_unit);

        if (
            !Number.isInteger(cropId) ||
            cropId <= 0 ||
            !Number.isFinite(listingQuantity) ||
            listingQuantity <= 0 ||
            !Number.isFinite(price) ||
            price <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop, quantity or price."
            });
        }

        // farmer_crops.farmer_id references users.id
        const [crops] = await db.execute(
            `SELECT
                id,
                farmer_id,
                farming_status
             FROM farmer_crops
             WHERE id = ?
               AND farmer_id = ?
               AND farming_status = 'HARVESTED'`,
            [cropId, userId]
        );

        console.log("MARKETPLACE OWNERSHIP CHECK:", {
            requestedCropId: cropId,
            authenticatedUserId: userId,
            matchedCrops: crops
        });

        if (crops.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Harvested crop not found or not owned by you."
            });
        }

        const [result] = await db.execute(
            `INSERT INTO marketplace_listings
            (
                farmer_crop_id,
                quantity,
                available_quantity,
                unit,
                price_per_unit,
                location,
                description
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                cropId,
                listingQuantity,
                listingQuantity,
                unit || "KG",
                price,
                location || null,
                description || null
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Marketplace listing created successfully.",
            listingId: result.insertId
        });

    } catch (error) {
        console.error("Create listing error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create listing."
        });
    }
};

// ==========================================
// GET MY LISTINGS
// ==========================================

exports.getMyListings = async (req, res) => {
    try {
        const userId = Number(req.user.id);

        const [rows] = await db.execute(
            `SELECT
                ml.*,
                c.crop_name
             FROM marketplace_listings ml
             INNER JOIN farmer_crops fc
                ON fc.id = ml.farmer_crop_id
             INNER JOIN crops c
                ON c.id = fc.crop_id
             WHERE fc.farmer_id = ?
             ORDER BY ml.created_at DESC`,
            [userId]
        );

        return res.status(200).json({
            success: true,
            listings: rows
        });

    } catch (error) {
        console.error("My listings error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load your listings."
        });
    }
};

// ==========================================
// DELETE / DEACTIVATE MY LISTING
// ==========================================

exports.deleteListing = async (req, res) => {
    try {
        const userId = Number(req.user.id);
        const listingId = Number(req.params.id);

        const [result] = await db.execute(
            `UPDATE marketplace_listings ml
             INNER JOIN farmer_crops fc
                ON fc.id = ml.farmer_crop_id
             SET ml.status = 'INACTIVE'
             WHERE ml.id = ?
               AND fc.farmer_id = ?
               AND ml.status != 'INACTIVE'`,
            [listingId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Listing not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Listing deactivated successfully."
        });

    } catch (error) {
        console.error("Delete listing error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to deactivate listing."
        });
    }
};
