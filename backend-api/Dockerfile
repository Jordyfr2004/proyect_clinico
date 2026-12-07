# syntax=docker/dockerfile:1
FROM php:8.4-cli-bookworm AS extensiones
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev libpng-dev \
    && docker-php-ext-install -j2 pdo_pgsql gd \
    && if ! php -m | grep -qx ftp; then docker-php-ext-install ftp; fi \
    && rm -rf /var/lib/apt/lists/*

FROM php:8.4-cli-bookworm AS php-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq5 libpng16-16 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=extensiones /usr/local/lib/php/extensions/ /usr/local/lib/php/extensions/
COPY --from=extensiones /usr/local/etc/php/conf.d/ /usr/local/etc/php/conf.d/
WORKDIR /app

FROM php-base AS dependencias
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
ENV COMPOSER_ALLOW_SUPERUSER=1
RUN apt-get update \
    && apt-get install -y --no-install-recommends unzip \
    && rm -rf /var/lib/apt/lists/*
COPY composer.json composer.lock ./
RUN composer install --no-dev --prefer-dist --no-interaction --no-progress --no-scripts --optimize-autoloader

FROM php-base AS runtime
COPY --chown=www-data:www-data . /app
COPY --from=dependencias --chown=www-data:www-data /app/vendor/ /app/vendor/
RUN install -d -o www-data -g www-data storage/logs storage/framework/cache/data \
        storage/framework/sessions storage/framework/views storage/app/private bootstrap/cache \
    && install -o www-data -g www-data -m 0660 /dev/null database/laboratorio.sqlite

ENV LOG_CHANNEL=stderr APP_DEBUG=false
USER www-data
EXPOSE 8000
WORKDIR /app/public
CMD ["php", "-S", "0.0.0.0:8000", "../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"]
