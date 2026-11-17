-- Contas geradas pela diretoria ("Gerar acesso") com o e-mail do cadastro: o e-mail vale como verificado.
-- Sem isso, o primeiro login pelo link no e-mail apagaria a senha que a pessoa criou.
UPDATE "auth_users" u SET "email_verified" = true WHERE u."username" IS NOT NULL AND NOT u."email_verified" AND u."email" NOT LIKE '%@sem-email.invalid' AND EXISTS (SELECT 1 FROM "people" p WHERE p."user_id" = u."id" AND lower(p."email") = lower(u."email"));
