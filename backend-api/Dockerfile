FROM php:8.3-cli

# SQLite (PDO y sqlite3), mbstring y XML ya vienen en la imagen base.
# FTP satisface Flysystem y pdo_pgsql conserva el soporte de PostgreSQL del backend.
# pcntl permite que Artisan atienda la señal de parada enviada por Docker.
# unzip permite que Composer extraiga los paquetes de distribución.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev unzip \
    && docker-php-ext-install -j"$(nproc)" ftp pcntl pdo_pgsql \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2.10.3 /usr/bin/composer /usr/local/bin/composer
WORKDIR /var/www/html

# El contexto filtrado excluye configuraciones privadas y dependencias locales.
COPY . .

# Crea directorios vacíos de Laravel e instala las versiones del archivo de bloqueo.
# La comprobación usa PHP real y no instala las dependencias de desarrollo.
RUN mkdir -p bootstrap/cache storage/app/private storage/app/public \
        storage/framework/cache/data storage/framework/sessions \
        storage/framework/views storage/logs \
    && COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --prefer-dist --no-interaction --no-progress --optimize-autoloader \
    && composer check-platform-reqs --lock --no-interaction \
    && chown -R www-data:www-data bootstrap/cache storage

# Servidor de desarrollo de Laravel, exclusivamente para la práctica.
USER www-data
EXPOSE 8000
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
