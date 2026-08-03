SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE DATABASE IF NOT EXISTS `almacen_oportunidades`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `almacen_oportunidades`;

CREATE TABLE IF NOT EXISTS `clientes` (
  `id_cliente` int(11) NOT NULL AUTO_INCREMENT,
  `telefono` varchar(20) NOT NULL,
  `correo` varchar(150) DEFAULT NULL,
  `flujo_conversacion` varchar(30) DEFAULT NULL,
  `estado_conversacion` varchar(50) DEFAULT NULL,
  `contexto_conversacion` longtext DEFAULT NULL,
  `ultima_interaccion_whatsapp` datetime DEFAULT NULL,
  PRIMARY KEY (`id_cliente`),
  UNIQUE KEY `telefono` (`telefono`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `articulos` (
  `id_articulo` int(11) NOT NULL AUTO_INCREMENT,
  `referencia` varchar(50) DEFAULT NULL,
  `nombre` varchar(150) NOT NULL,
  `descripcion` text DEFAULT NULL,
  `imagen_1_url` varchar(500) DEFAULT NULL,
  `imagen_2_url` varchar(500) DEFAULT NULL,
  `marca` varchar(100) DEFAULT NULL,
  `categoria` varchar(100) DEFAULT NULL,
  `estado` varchar(20) DEFAULT 'Disponible',
  `precio` decimal(10,2) DEFAULT NULL,
  PRIMARY KEY (`id_articulo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ventas` (
  `id_venta` int(11) NOT NULL AUTO_INCREMENT,
  `id_cliente` int(11) NOT NULL,
  `fecha_venta` timestamp NOT NULL DEFAULT current_timestamp(),
  `total` decimal(10,2) DEFAULT NULL,
  `modalidad_pago` varchar(30) DEFAULT NULL,
  `convenio` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id_venta`),
  KEY `id_cliente` (`id_cliente`),
  CONSTRAINT `ventas_ibfk_1`
    FOREIGN KEY (`id_cliente`) REFERENCES `clientes` (`id_cliente`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `intereses` (
  `id_interes` int(11) NOT NULL AUTO_INCREMENT,
  `id_cliente` int(11) NOT NULL,
  `termino_busqueda` varchar(255) NOT NULL,
  `fecha_busqueda` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_interes`),
  KEY `id_cliente` (`id_cliente`),
  CONSTRAINT `intereses_ibfk_1`
    FOREIGN KEY (`id_cliente`) REFERENCES `clientes` (`id_cliente`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `detalle_ventas` (
  `id_detalle` int(11) NOT NULL AUTO_INCREMENT,
  `id_venta` int(11) NOT NULL,
  `id_articulo` int(11) NOT NULL,
  `cantidad` int(11) DEFAULT 1,
  `precio_item` decimal(10,2) NOT NULL,
  PRIMARY KEY (`id_detalle`),
  KEY `id_venta` (`id_venta`),
  KEY `id_articulo` (`id_articulo`),
  CONSTRAINT `detalle_ventas_ibfk_1`
    FOREIGN KEY (`id_venta`) REFERENCES `ventas` (`id_venta`)
    ON DELETE CASCADE,
  CONSTRAINT `detalle_ventas_ibfk_2`
    FOREIGN KEY (`id_articulo`) REFERENCES `articulos` (`id_articulo`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `documentos_clientes` (
  `id_documento` int(11) NOT NULL AUTO_INCREMENT,
  `id_cliente` int(11) NOT NULL,
  `lado_documento` varchar(20) NOT NULL,
  `ruta_archivo` varchar(500) NOT NULL,
  `mime_type` varchar(100) DEFAULT NULL,
  `mensaje_id` varchar(100) DEFAULT NULL,
  `fecha_registro` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_documento`),
  KEY `idx_documentos_clientes_id_cliente` (`id_cliente`),
  CONSTRAINT `fk_documentos_clientes_cliente`
    FOREIGN KEY (`id_cliente`) REFERENCES `clientes` (`id_cliente`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `security_audit_logs` (
  `id_audit` int(11) NOT NULL AUTO_INCREMENT,
  `channel` varchar(30) NOT NULL,
  `action` varchar(80) NOT NULL,
  `outcome` varchar(40) NOT NULL,
  `actor_type` varchar(40) NOT NULL DEFAULT 'system',
  `actor_id` varchar(150) DEFAULT NULL,
  `ip_address` varchar(100) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `request_path` varchar(255) DEFAULT NULL,
  `metadata` longtext DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_audit`),
  KEY `idx_security_audit_channel` (`channel`),
  KEY `idx_security_audit_action` (`action`),
  KEY `idx_security_audit_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_role_reference` (
  `role_key` varchar(30) NOT NULL,
  `label` varchar(80) NOT NULL,
  `permissions_json` longtext NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`role_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `message_processing_audit` (
  `id_audit` bigint(20) NOT NULL AUTO_INCREMENT,
  `trace_id` varchar(64) NOT NULL,
  `batch_id` varchar(64) NOT NULL,
  `message_id` varchar(100) DEFAULT NULL,
  `jid` varchar(120) DEFAULT NULL,
  `event_type` varchar(50) NOT NULL,
  `status` varchar(30) NOT NULL,
  `attempt` int(11) NOT NULL DEFAULT 1,
  `latency_ms` int(11) DEFAULT NULL,
  `processing_ms` int(11) DEFAULT NULL,
  `error_message` varchar(500) DEFAULT NULL,
  `payload_json` longtext DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_audit`),
  KEY `idx_message_processing_audit_trace` (`trace_id`),
  KEY `idx_message_processing_audit_batch` (`batch_id`),
  KEY `idx_message_processing_audit_jid` (`jid`),
  KEY `idx_message_processing_audit_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `message_processing_failures` (
  `id_failure` bigint(20) NOT NULL AUTO_INCREMENT,
  `trace_id` varchar(64) NOT NULL,
  `batch_id` varchar(64) NOT NULL,
  `message_id` varchar(100) DEFAULT NULL,
  `jid` varchar(120) DEFAULT NULL,
  `failure_reason` varchar(500) NOT NULL,
  `last_attempt` int(11) NOT NULL DEFAULT 1,
  `payload_json` longtext DEFAULT NULL,
  `alert_notified` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `resolved_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id_failure`),
  KEY `idx_message_processing_failures_batch` (`batch_id`),
  KEY `idx_message_processing_failures_jid` (`jid`),
  KEY `idx_message_processing_failures_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `message_processing_inbox` (
  `id_queue` bigint(20) NOT NULL AUTO_INCREMENT,
  `trace_id` varchar(64) NOT NULL,
  `batch_id` varchar(64) NOT NULL,
  `message_id` varchar(100) DEFAULT NULL,
  `jid` varchar(120) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'queued',
  `attempt_count` int(11) NOT NULL DEFAULT 1,
  `payload_json` longtext NOT NULL,
  `last_error` varchar(500) DEFAULT NULL,
  `available_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `locked_at` timestamp NULL DEFAULT NULL,
  `completed_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id_queue`),
  KEY `idx_message_processing_inbox_status` (`status`),
  KEY `idx_message_processing_inbox_available` (`available_at`),
  KEY `idx_message_processing_inbox_jid` (`jid`),
  KEY `idx_message_processing_inbox_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `admin_role_reference` (`role_key`, `label`, `permissions_json`)
VALUES
  ('admin', 'Administrador', '["dashboard","articulos","intereses","whatsapp:send"]'),
  ('catalogo', 'Gestor de catalogo', '["dashboard","articulos"]'),
  ('analista', 'Analista comercial', '["dashboard","intereses"]')
ON DUPLICATE KEY UPDATE
  `label` = VALUES(`label`),
  `permissions_json` = VALUES(`permissions_json`);

INSERT INTO `articulos` (
  `id_articulo`,
  `referencia`,
  `nombre`,
  `descripcion`,
  `imagen_1_url`,
  `imagen_2_url`,
  `marca`,
  `categoria`,
  `estado`,
  `precio`
)
VALUES
  (
    1,
    'WT13NVTB.DNBECOL',
    'Lavadora LG Carga Superior 13 Kg TurboDrum',
    'Lavadora LG carga superior de 13 kg con sistema TurboDrum y gran capacidad para el hogar.',
    'https://www.lg.com/content/dam/channel/wcms/co/hs2026/wt13nvtb/2010x1334/1.%20FRONTAL%20WT13NVTB_2010x1334.jpg/jcr:content/renditions/thum-1600x1062.jpeg?w=800',
    'https://www.lg.com/content/dam/channel/wcms/co/hs2026/wt13nvtb/2010x1334/7.%20COTA_2010x1334.jpg/jcr:content/renditions/thum-1600x1062.jpeg?w=800',
    'LG',
    'Lavadoras',
    'Disponible',
    1599900.00
  ),
  (
    2,
    '50NU855BPSA.AWC',
    'Televisor LG 50" 4K UHD Smart TV webOS',
    NULL,
    NULL,
    NULL,
    'LG',
    'Televisores',
    'Disponible',
    1899900.00
  ),
  (
    3,
    'MDR700FGM45CO2',
    'Nevecón Midea Plus Inverter Multi Air Flow',
    NULL,
    NULL,
    NULL,
    'Midea',
    'Nevecones',
    'Disponible',
    3499900.00
  ),
  (
    4,
    'HB-5.5L-DIGITAL',
    'Freidora de Aire Digital Hamilton Beach 5.5L',
    NULL,
    NULL,
    NULL,
    'Hamilton Beach',
    'Electromenores',
    'Disponible',
    329900.00
  ),
  (
    5,
    'E1504FA-BQ4777W',
    'Portátil ASUS Vivobook Go 15 Ryzen 3 8GB 512GB SSD',
    NULL,
    NULL,
    NULL,
    'ASUS',
    'Computadores',
    'Disponible',
    1649900.00
  )
ON DUPLICATE KEY UPDATE
  `referencia` = VALUES(`referencia`),
  `nombre` = VALUES(`nombre`),
  `descripcion` = VALUES(`descripcion`),
  `imagen_1_url` = VALUES(`imagen_1_url`),
  `imagen_2_url` = VALUES(`imagen_2_url`),
  `marca` = VALUES(`marca`),
  `categoria` = VALUES(`categoria`),
  `estado` = VALUES(`estado`),
  `precio` = VALUES(`precio`);

ALTER TABLE `articulos` AUTO_INCREMENT = 6;

-- La autenticación del panel administrativo se define por variables de entorno.
-- Configura ADMIN_PANEL_ACCOUNTS_JSON con una cuenta de rol "admin" para el primer acceso.
